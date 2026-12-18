import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { movieInputSchema } from '@frame/contracts';
import { z } from 'zod';
const rows = z
  .array(
    z.object({
      seedKey: z.string(),
      title: z.string(),
      year: z.number().int(),
      genres: z.array(z.string()),
      sourceUrl: z.string().url(),
    }),
  )
  .min(200)
  .parse(
    JSON.parse(
      readFileSync(new URL('./data/movies.json', import.meta.url), 'utf8'),
    ),
  );
if (new Set(rows.map((r) => r.seedKey)).size !== rows.length)
  throw new Error('Duplicate seed keys');
for (const { title, year, genres } of rows)
  movieInputSchema.parse({ title, year, genres });
const reviewed = z.array(movieInputSchema.extend({
  seedKey: z.string(),
  addedAt: z.string().datetime(),
  review: z.object({ reviewedAt: z.string(), basis: z.string(), source: z.string().url(), editionNote: z.string() }),
})).parse(JSON.parse(readFileSync(new URL('./data/reviewed-movies.json', import.meta.url),'utf8')));
// Stable UUIDs across clean databases; no random or network-derived seed values.
export function stableId(key: string) {
  const h = createHash('sha256').update(key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export async function seedCatalog(db: PrismaClient) {
  await db.$transaction(
    rows.map(({ seedKey, title, year, genres }) =>
      db.movie.upsert({
        where: { seedKey },
        create: {
          id: stableId(seedKey),
          seedKey,
          title,
          year,
          genres,
          director: null,
          minimumAge: null,
          createdAt: new Date('2026-01-01T00:00:00Z'),
          updatedAt: new Date('2026-01-01T00:00:00Z'),
        },
        update: {},
      }),
    ),
  );
  // Explicit source-reviewed additions only. Never reclassify or overwrite an existing record.
  await db.$transaction(reviewed.map(({review: _review, addedAt, ...movie}) => db.movie.upsert({
    where: {seedKey: movie.seedKey},
    create: {...movie, id: stableId(movie.seedKey), createdAt: new Date(addedAt), updatedAt: new Date(addedAt)},
    update: {},
  })));
  return rows.length + reviewed.length;
}
