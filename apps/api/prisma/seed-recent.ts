import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { PrismaClient } from '@prisma/client';
import { movieInputSchema } from '@frame/contracts';
import { createDatabase } from '../src/db.js';
import { stableId } from './seed-catalog.js';
import { z } from 'zod';
// Optional collection of 2025–2026 releases. Ages come from the published rating
// recorded on each row. Existing records are never changed.
const rows = z
  .array(
    movieInputSchema.extend({
      seedKey: z.string(),
      sourceUrl: z.string().url(),
      rating: z.string(),
    }),
  )
  .parse(
    JSON.parse(
      readFileSync(new URL('./data/recent.json', import.meta.url), 'utf8'),
    ),
  );
export async function seedRecent(db: PrismaClient) {
  const now = Date.now();
  // Render's free Postgres tier can time out a single transaction containing
  // the whole snapshot. Small batches keep the seed idempotent while allowing
  // a slow remote database to commit progress safely.
  const batchSize = 20;
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    await db.$transaction(
      batch.map(({ sourceUrl: _source, rating: _rating, ...movie }, offset) =>
        db.movie.upsert({
          where: { seedKey: movie.seedKey },
          // Rows are ordered newest release first; keep that order in "Recently added".
          create: {
            id: stableId(movie.seedKey),
            createdAt: new Date(now - (start + offset) * 1000),
            ...movie,
          },
          update: {},
        }),
      ),
      { maxWait: 30_000, timeout: 120_000 },
    );
  }
  return rows.length;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const db = createDatabase();
  try {
    console.log(
      `Seeded ${await seedRecent(db)} recent films (existing records preserved).`,
    );
  } finally {
    await db.$disconnect();
  }
}
