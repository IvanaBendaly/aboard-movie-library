import { createDatabase } from '../src/db.js';
import { z } from 'zod';
const email = z
  .string()
  .email()
  .transform((v) => v.toLowerCase())
  .parse(process.argv[2]);
const db = createDatabase();
try {
  await db.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { email },
      data: { role: 'ADMIN' },
    });
    await tx.session.deleteMany({ where: { userId: user.id } });
  });
  console.log(
    'Administrator promoted; existing sessions revoked. Sign in again.',
  );
} finally {
  await db.$disconnect();
}
