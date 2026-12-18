// Maintainer-only importer. The app seed reads the checked-in snapshot offline.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const raw = readFileSync('.tmp/movies-source.json');
const source = JSON.parse(raw);
const seen = new Set();
const records = source
  .filter((m) => m.title && m.year && m.href && m.genres?.length)
  .sort((a, b) => a.year - b.year || a.title.localeCompare(b.title, 'en'))
  .filter((m) => {
    if (seen.has(m.href)) return false;
    seen.add(m.href);
    return true;
  })
  .slice(0, 220)
  .map((m) => ({
    seedKey: `wikipedia:${m.href}`,
    title: m.title,
    year: m.year,
    genres: m.genres,
    sourceUrl: `https://en.wikipedia.org/wiki/${m.href}`,
  }));
if (records.length < 200) throw new Error('Insufficient real movies');
mkdirSync('apps/api/prisma/data', { recursive: true });
writeFileSync(
  'apps/api/prisma/data/movies.json',
  JSON.stringify(records, null, 2) + '\n',
);
copyFileSync(
  '.tmp/movies-license.txt',
  'apps/api/prisma/data/LICENSE.source.txt',
);
writeFileSync(
  'apps/api/prisma/data/provenance.json',
  JSON.stringify(
    {
      source: 'https://github.com/prust/wikipedia-movie-data',
      file: 'movies-2020s.json',
      retrievedOn: '2026-12-18',
      sha256: createHash('sha256').update(raw).digest('hex'),
      count: records.length,
      selection:
        'First 220 unique Wikipedia hrefs ordered by year and English title. Only factual title/year/genre fields retained. No posters or article extracts copied.',
    },
    null,
    2,
  ) + '\n',
);
