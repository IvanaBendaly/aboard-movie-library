import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { authRepository } from './repository.js';
import { hashPassword, verifyPassword } from './password.js';
import { validateBirthDate } from '../policy.js';
import { AppError } from '../errors.js';
export const tokenHash = (token: string) =>
  createHash('sha256').update(token).digest('hex');
export function authService(db: PrismaClient, ttlHours: number) {
  const repo = authRepository(db);
  const dummy = hashPassword(randomBytes(32).toString('hex'));
  return {
    async register(input: {
      email: string;
      password: string;
      dateOfBirth: string;
    }) {
      const dob = validateBirthDate(input.dateOfBirth);
      return repo.createUser(
        input.email,
        await hashPassword(input.password),
        dob,
      );
    },
    async login(email: string, password: string) {
      const user = await repo.findUser(email);
      const valid = await verifyPassword(
        password,
        user?.passwordHash ?? (await dummy),
      );
      if (!user || !valid)
        throw new AppError(
          401,
          'INVALID_CREDENTIALS',
          'Invalid email or password',
        );
      return user;
    },
    async issue(userId: string, oldToken?: string) {
      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + ttlHours * 3600000);
      await db.$transaction(async (tx) => {
        if (oldToken)
          await tx.session.deleteMany({
            where: { tokenHash: tokenHash(oldToken) },
          });
        await tx.session.create({
          data: { tokenHash: tokenHash(token), userId, expiresAt },
        });
      });
      return { token, expiresAt };
    },
    async resolve(token?: string) {
      if (!token || !/^[a-f0-9]{64}$/.test(token)) return undefined;
      const session = await repo.findSession(tokenHash(token));
      if (!session) return undefined;
      if (session.expiresAt <= new Date()) {
        await repo.deleteSession(session.tokenHash);
        return undefined;
      }
      return session.user;
    },
    async logout(token?: string) {
      if (token) await repo.deleteSession(tokenHash(token));
    },
  };
}
