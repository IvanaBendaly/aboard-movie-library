import { describe, it, expect } from 'vitest';
import request from 'supertest';
import type { PrismaClient } from '@prisma/client';
import { ageOn, validateBirthDate, visibility } from '../src/policy.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { readConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import {
  registerSchema,
  movieInputSchema,
  movieQuerySchema,
  moviePatchSchema,
  dateSchema,
} from '@frame/contracts';
describe('age policy', () => {
  it('uses UTC calendar birthdays', () => {
    const dob = new Date('2008-12-18');
    expect(ageOn(dob, new Date('2026-12-17T23:59:59Z'))).toBe(17);
    expect(ageOn(dob, new Date('2026-12-18T00:00:00Z'))).toBe(18);
  });
  it('treats leap birthdays as March 1 in non-leap years', () => {
    expect(ageOn(new Date('2008-02-29'), new Date('2026-02-28'))).toBe(17);
    expect(ageOn(new Date('2008-02-29'), new Date('2026-03-01'))).toBe(18);
  });
  it('rejects future and implausible birthdates', () => {
    expect(() => validateBirthDate('2100-01-01')).toThrow();
    expect(() => validateBirthDate('1800-01-01')).toThrow();
  });
  it('excludes unclassified movies and limits anonymous viewers', () => {
    expect(visibility()).toEqual({ minimumAge: { not: null, lte: 0 } });
    expect(
      visibility(
        { id: 'a', role: 'MEMBER', dateOfBirth: new Date('2010-01-01') },
        new Date('2026-01-01'),
      ),
    ).toEqual({ minimumAge: { not: null, lte: 16 } });
    expect(
      visibility({
        id: 'a',
        role: 'ADMIN',
        dateOfBirth: new Date('2000-01-01'),
      }),
    ).toEqual({});
  });
});
describe('contracts', () => {
  it('does not apply creation defaults to a partial edit', () => {
    expect(moviePatchSchema.parse({ title: 'New title' })).toEqual({
      title: 'New title',
    });
    expect(moviePatchSchema.safeParse({}).success).toBe(false);
  });
  it('rejects impossible dates and role injection', () => {
    expect(dateSchema.safeParse('2025-02-29').success).toBe(false);
    expect(
      registerSchema.safeParse({
        email: 'a@b.com',
        password: 'secure-password',
        dateOfBirth: '2000-01-01',
        role: 'ADMIN',
      }).success,
    ).toBe(false);
  });
  it('defaults movies to unclassified', () =>
    expect(
      movieInputSchema.parse({
        title: 'Example',
        year: 2000,
        director: 'Director',
        genres: ['Drama'],
      }).minimumAge,
    ).toBeNull());
  it('reports malformed and insecure image URLs as validation errors', () => {
    for (const posterUrl of ['abc', 'http://a.b/c.jpg', 'javascript:alert(1)'])
      expect(moviePatchSchema.safeParse({ posterUrl }).success).toBe(false);
    expect(
      moviePatchSchema.safeParse({ posterUrl: 'https://a.b/c.jpg' }).success,
    ).toBe(true);
  });
  it('bounds pagination and rejects unknown query fields', () => {
    expect(movieQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(movieQuerySchema.safeParse({ minimumAge: 21 }).success).toBe(false);
  });
});
describe('passwords', () => {
  it('salts hashes and verifies passwords', async () => {
    const a = await hashPassword('a long password');
    const b = await hashPassword('a long password');
    expect(a).not.toBe(b);
    expect(await verifyPassword('a long password', a)).toBe(true);
    expect(await verifyPassword('wrong', a)).toBe(false);
  });
});
describe('HTTP perimeter (no database)', () => {
  const config = readConfig({
    DATABASE_URL: 'postgresql://localhost/frame_test',
    NODE_ENV: 'test',
  });
  const app = createApp({} as PrismaClient, config);
  it('serves health with security headers', async () => {
    const r = await request(app).get('/api/health');
    expect(r.status).toBe(200);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['cache-control']).toBe('no-store');
  });
  it('rejects missing and foreign Origin', async () => {
    expect((await request(app).post('/api/auth/login').send({})).status).toBe(
      403,
    );
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Origin', 'https://evil.example')
          .send({})
      ).status,
    ).toBe(403);
  });
  it('rejects unauthenticated catalog mutation', async () => {
    expect(
      (
        await request(app)
          .post('/api/movies')
          .set('Origin', config.APP_ORIGIN)
          .send({})
      ).status,
    ).toBe(401);
  });
  it('returns structured validation errors', async () => {
    const r = await request(app)
      .post('/api/auth/register')
      .set('Origin', config.APP_ORIGIN)
      .send({});
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
    expect(r.body.error.requestId).toBeTruthy();
  });
  it('rejects malformed JSON', async () => {
    const r = await request(app)
      .post('/api/auth/login')
      .set('Origin', config.APP_ORIGIN)
      .set('Content-Type', 'application/json')
      .send('{');
    expect(r.status).toBe(400);
  });
  it('requires HTTPS in production', () =>
    expect(() =>
      readConfig({
        DATABASE_URL: config.DATABASE_URL,
        NODE_ENV: 'production',
      }),
    ).toThrow());
});
