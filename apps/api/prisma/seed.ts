import { createDatabase } from '../src/db.js';
import { seedCatalog } from './seed-catalog.js';
const db = createDatabase();
try {
  const count = await seedCatalog(db);
  console.log(
    `Seeded ${count} real movies (220 unclassified baseline + 8 source-reviewed public classics; existing records preserved).`,
  );
} finally {
  await db.$disconnect();
}
