import type { PrismaClient } from '@prisma/client';
export function authRepository(db: PrismaClient) {
  return {
    findUser: (email: string) => db.user.findUnique({ where: { email } }),
    createUser: (email: string, passwordHash: string, dateOfBirth: Date) =>
      db.user.create({
        data: { email, passwordHash, dateOfBirth, role: 'MEMBER' },
      }),
    findSession: (tokenHash: string) =>
      db.session.findUnique({ where: { tokenHash }, include: { user: true } }),
    createSession: (tokenHash: string, userId: string, expiresAt: Date) =>
      db.session.create({ data: { tokenHash, userId, expiresAt } }),
    deleteSession: (tokenHash: string) =>
      db.session.deleteMany({ where: { tokenHash } }),
  };
}
