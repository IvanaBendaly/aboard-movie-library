import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import { createDatabase } from '../src/db.js';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config.js';
import { tokenHash } from '../src/auth/service.js';
import { seedCatalog } from '../prisma/seed-catalog.js';
import { seedRecent } from '../prisma/seed-recent.js';
import {
  movieListSchema,
  authResponseSchema,
  watchlistResponseSchema,
} from '@frame/contracts';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test'))
  throw new Error(
    'Set TEST_DATABASE_URL to a migrated disposable database whose name ends in _test. Tests delete its records.',
  );
const db = createDatabase(url);
const origin = 'http://localhost:5173';
const config = readConfig({
  DATABASE_URL: url,
  NODE_ENV: 'test',
  APP_ORIGIN: origin,
});
const app = createApp(db, config);
const teen = request.agent(app),
  other = request.agent(app),
  admin = request.agent(app);
const password = 'a secure test password';
let publicId: string, restrictedId: string, unknownId: string, teenId: string;
beforeAll(async () => {
  await db.watchlistEntry.deleteMany();
  await db.session.deleteMany();
  await db.movie.deleteMany();
  await db.user.deleteMany();
}, 30000);
afterAll(async () => {
  await db.$disconnect();
});
describe('PostgreSQL API integration', () => {
  it('sets production cookie protections', async () => {
    const production = createApp(db, {
      ...config,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://frame.example',
    });
    const r = await request(production)
      .post('/api/auth/register')
      .set('Origin', 'https://frame.example')
      .send({
        email: 'secure@example.com',
        password,
        dateOfBirth: '1990-01-01',
      });
    expect(r.status).toBe(201);
    const cookie = (r.headers['set-cookie'] as unknown as string[])[0]!;
    expect(cookie).toContain('__Host-frame_session=');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).not.toContain('Domain=');
  });
  it('registers members with secure cookie and normalized email', async () => {
    const dob = new Date();
    dob.setUTCFullYear(dob.getUTCFullYear() - 15);
    const r = await teen
      .post('/api/auth/register')
      .set('Origin', origin)
      .send({
        email: 'Teen@Example.com',
        password,
        dateOfBirth: dob.toISOString().slice(0, 10),
      });
    expect(r.status).toBe(201);
    authResponseSchema.parse(r.body);
    teenId = r.body.user.id;
    expect(r.body.user.role).toBe('MEMBER');
    expect(r.body.user.email).toBe('teen@example.com');
    expect(r.body.user.passwordHash).toBeUndefined();
    const cookies = r.headers['set-cookie'] as unknown as string[];
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('SameSite=Lax');
    const raw = cookies[0]!.split(';')[0]!.split('=')[1]!;
    expect(
      await db.session.findUnique({ where: { tokenHash: tokenHash(raw) } }),
    ).not.toBeNull();
    expect(
      await db.session.findUnique({ where: { tokenHash: raw } }),
    ).toBeNull();
  });
  it('rejects privilege injection, future DOB, duplicate email, and bad login', async () => {
    expect(
      (
        await request(app)
          .post('/api/auth/register')
          .set('Origin', origin)
          .send({
            email: 'bad@example.com',
            password,
            dateOfBirth: '2000-01-01',
            role: 'ADMIN',
          })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/auth/register')
          .set('Origin', origin)
          .send({
            email: 'bad@example.com',
            password,
            dateOfBirth: '2099-01-01',
          })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/auth/register')
          .set('Origin', origin)
          .send({
            email: 'teen@example.com',
            password,
            dateOfBirth: '2000-01-01',
          })
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ email: 'teen@example.com', password: 'incorrect password' })
      ).status,
    ).toBe(401);
  });
  it('creates other member and admin through trusted database action', async () => {
    expect(
      (
        await other.post('/api/auth/register').set('Origin', origin).send({
          email: 'other@example.com',
          password,
          dateOfBirth: '1990-01-01',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await admin.post('/api/auth/register').set('Origin', origin).send({
          email: 'admin@example.com',
          password,
          dateOfBirth: '1990-01-01',
        })
      ).status,
    ).toBe(201);
    await db.user.update({
      where: { email: 'admin@example.com' },
      data: { role: 'ADMIN' },
    });
  });
  it('denies public/member catalog mutation and lets admin create', async () => {
    const movie = {
      title: 'Public fixture',
      year: 2000,
      director: 'Test Director',
      genres: ['Drama'],
      minimumAge: 0,
    };
    expect(
      (await request(app).post('/api/movies').set('Origin', origin).send(movie))
        .status,
    ).toBe(401);
    expect(
      (await teen.post('/api/movies').set('Origin', origin).send(movie)).status,
    ).toBe(403);
    const p = await admin.post('/api/movies').set('Origin', origin).send(movie);
    expect(p.status).toBe(201);
    publicId = p.body.id;
    const r = await admin
      .post('/api/movies')
      .set('Origin', origin)
      .send({ ...movie, title: 'Restricted fixture', minimumAge: 18 });
    restrictedId = r.body.id;
    const u = await admin
      .post('/api/movies')
      .set('Origin', origin)
      .send({ ...movie, title: 'Unclassified fixture', minimumAge: null });
    unknownId = u.body.id;
  });
  it('filters list, counts, search, direct lookup and unknown ratings', async () => {
    for (const client of [request(app), teen]) {
      const r = await client.get('/api/movies');
      expect(r.status).toBe(200);
      movieListSchema.parse(r.body);
      expect(r.body.pagination.total).toBe(1);
      expect(r.body.data.map((m: { id: string }) => m.id)).toEqual([publicId]);
      expect((await client.get(`/api/movies/${restrictedId}`)).status).toBe(
        404,
      );
      expect((await client.get(`/api/movies/${unknownId}`)).status).toBe(404);
      expect(
        (await client.get('/api/movies?search=Restricted')).body.pagination
          .total,
      ).toBe(0);
    }
    expect((await other.get('/api/movies')).body.pagination.total).toBe(2);
    expect((await admin.get('/api/movies')).body.pagination.total).toBe(3);
  });
  it('searches, filters, sorts and paginates deterministically', async () => {
    const r = await admin.get(
      '/api/movies?genre=Drama&year=2000&sort=title&order=desc&pageSize=1&page=2',
    );
    expect(r.status).toBe(200);
    expect(r.body.data[0].id).toBe(restrictedId);
    expect(r.body.pagination).toEqual({
      page: 2,
      pageSize: 1,
      total: 3,
      totalPages: 3,
    });
    expect((await admin.get('/api/movies?page=0')).status).toBe(400);
    expect((await admin.get('/api/movies?sort=passwordHash')).status).toBe(400);
  });
  it('enforces watchlist ownership and idempotent additions', async () => {
    expect(
      (
        await teen
          .post('/api/watchlist')
          .set('Origin', origin)
          .send({ movieId: restrictedId })
      ).status,
    ).toBe(404);
    expect(
      (
        await teen
          .post('/api/watchlist')
          .set('Origin', origin)
          .send({ movieId: unknownId })
      ).status,
    ).toBe(404);
    expect(
      (
        await teen
          .post('/api/watchlist')
          .set('Origin', origin)
          .send({ movieId: publicId, userId: 'someone-else' })
      ).status,
    ).toBe(400);
    for (let i = 0; i < 2; i++)
      expect(
        (
          await teen
            .post('/api/watchlist')
            .set('Origin', origin)
            .send({ movieId: publicId })
        ).status,
      ).toBe(204);
    const r = await teen.get('/api/watchlist');
    watchlistResponseSchema.parse(r.body);
    expect(r.body.pagination.total).toBe(1);
    expect((await other.get('/api/watchlist')).body.data).toEqual([]);
    expect(
      (await other.delete(`/api/watchlist/${publicId}`).set('Origin', origin))
        .status,
    ).toBe(204);
    expect((await teen.get('/api/watchlist')).body.pagination.total).toBe(1);
  });
  it('persists watched status without allowing cross-user changes', async () => {
    expect(
      (
        await teen
          .patch(`/api/watchlist/${publicId}`)
          .set('Origin', origin)
          .send({ status: 'WATCHED' })
      ).status,
    ).toBe(204);
    expect((await teen.get(`/api/watchlist/${publicId}`)).body.status).toBe(
      'WATCHED',
    );
    expect(
      (await teen.get('/api/watchlist?status=WATCHED')).body.pagination.total,
    ).toBe(1);
    expect(
      (await teen.get('/api/watchlist?status=WATCHLIST')).body.pagination.total,
    ).toBe(0);
    expect(
      (
        await other
          .patch(`/api/watchlist/${publicId}`)
          .set('Origin', origin)
          .send({ status: 'WATCHED' })
      ).status,
    ).toBe(404);
    expect(
      (await other.get(`/api/watchlist/${publicId}`)).body.status,
    ).toBeNull();
    expect(
      (
        await teen
          .patch(`/api/watchlist/${restrictedId}`)
          .set('Origin', origin)
          .send({ status: 'WATCHED' })
      ).status,
    ).toBe(404);
    expect(
      (
        await teen
          .patch(`/api/watchlist/${publicId}`)
          .set('Origin', origin)
          .send({ status: 'OTHER' })
      ).status,
    ).toBe(400);
  });
  it('supports HTTPS posters and rejects unsafe URLs', async () => {
    expect(
      (
        await admin
          .patch(`/api/movies/${publicId}`)
          .set('Origin', origin)
          .send({ posterUrl: 'https://example.com/poster.jpg' })
      ).body.posterUrl,
    ).toBe('https://example.com/poster.jpg');
    expect(
      (
        await admin
          .patch(`/api/movies/${publicId}`)
          .set('Origin', origin)
          .send({ posterUrl: 'javascript:alert(1)' })
      ).status,
    ).toBe(400);
  });
  it('lists editors’ picks without bypassing age rules', async () => {
    for (const id of [publicId, restrictedId])
      expect(
        (
          await admin.patch(`/api/movies/${id}`).set('Origin', origin).send({
            editorialPick: true,
            backdropUrl: 'https://example.com/backdrop.jpg',
            artworkCredit: 'Test Artist',
            artworkSource: 'https://example.com/source',
          })
        ).body,
      ).toMatchObject({ editorialPick: true, artworkCredit: 'Test Artist' });
    const picks = '/api/movies?collection=editors-picks';
    const r = await teen.get(picks);
    movieListSchema.parse(r.body);
    expect(r.body.data.map((m: { id: string }) => m.id)).toEqual([publicId]);
    expect((await admin.get(picks)).body.pagination.total).toBe(2);
    expect((await admin.get('/api/movies?collection=other')).status).toBe(400);
    expect(
      (
        await teen
          .patch(`/api/movies/${publicId}`)
          .set('Origin', origin)
          .send({ editorialPick: false })
      ).status,
    ).toBe(403);
  });
  it('re-evaluates watchlist visibility after classification changes', async () => {
    expect(
      (
        await admin
          .patch(`/api/movies/${publicId}`)
          .set('Origin', origin)
          .send({ minimumAge: 18 })
      ).status,
    ).toBe(200);
    expect((await teen.get('/api/watchlist')).body.pagination.total).toBe(0);
    expect((await teen.get(`/api/watchlist/${publicId}`)).status).toBe(404);
    expect(
      (
        await teen
          .patch(`/api/watchlist/${publicId}`)
          .set('Origin', origin)
          .send({ status: 'WATCHLIST' })
      ).status,
    ).toBe(404);
    expect((await teen.get(`/api/movies/${publicId}`)).status).toBe(404);
    expect(
      (
        await teen
          .patch(`/api/movies/${publicId}`)
          .set('Origin', origin)
          .send({ minimumAge: 0 })
      ).status,
    ).toBe(403);
    expect(
      (await teen.delete(`/api/watchlist/${publicId}`).set('Origin', origin))
        .status,
    ).toBe(204);
  });
  it('expires sessions and rotates tokens at login', async () => {
    await db.session.updateMany({
      where: { userId: teenId },
      data: { expiresAt: new Date(0) },
    });
    expect((await teen.get('/api/auth/me')).status).toBe(401);
    const first = await teen
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ email: 'teen@example.com', password });
    expect(first.status).toBe(200);
    const oldCookie = (
      first.headers['set-cookie'] as unknown as string[]
    )[0]!.split(';')[0]!;
    expect(
      (
        await teen
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ email: 'teen@example.com', password })
      ).status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', oldCookie)).status,
    ).toBe(401);
    expect(
      (await teen.post('/api/auth/logout').set('Origin', origin)).status,
    ).toBe(204);
    expect((await teen.get('/api/auth/me')).status).toBe(401);
  });
  it('preserves classification on title-only edits', async () => {
    const r = await admin
      .patch(`/api/movies/${unknownId}`)
      .set('Origin', origin)
      .send({ title: 'Renamed unclassified' });
    expect(r.status).toBe(200);
    expect(r.body.minimumAge).toBeNull();
    expect(r.body.director).toBe('Test Director');
    expect(r.body.seedKey).toBeUndefined();
    const p = await admin
      .patch(`/api/movies/${publicId}`)
      .set('Origin', origin)
      .send({ title: 'Renamed restricted' });
    expect(p.body.minimumAge).toBe(18);
  });
  it('cascades deleted movies and revokes admin access on role change', async () => {
    await other
      .post('/api/watchlist')
      .set('Origin', origin)
      .send({ movieId: restrictedId });
    expect(
      (await admin.delete(`/api/movies/${restrictedId}`).set('Origin', origin))
        .status,
    ).toBe(204);
    expect(
      await db.watchlistEntry.count({ where: { movieId: restrictedId } }),
    ).toBe(0);
    await db.user.update({
      where: { email: 'admin@example.com' },
      data: { role: 'MEMBER' },
    });
    expect(
      (await admin.delete(`/api/movies/${unknownId}`).set('Origin', origin))
        .status,
    ).toBe(403);
  });
  it('seeds 220 real movies deterministically and preserves reviewed records', async () => {
    await db.movie.deleteMany();
    expect(await seedCatalog(db)).toBe(220);
    const first = await db.movie.findMany({ orderBy: { id: 'asc' } });
    expect(first).toHaveLength(220);
    expect(first.every((m) => m.minimumAge === null)).toBe(true);
    expect((await request(app).get('/api/movies')).body.pagination.total).toBe(
      0,
    );
    await seedCatalog(db);
    expect(await db.movie.findMany({ orderBy: { id: 'asc' } })).toEqual(first);
    const id = first[0]!.id;
    await db.movie.update({
      where: { id },
      data: { title: 'Reviewed title', minimumAge: 12 },
    });
    await seedCatalog(db);
    expect(await db.movie.count()).toBe(220);
    expect(await db.movie.findUnique({ where: { id } })).toMatchObject({
      title: 'Reviewed title',
      minimumAge: 12,
    });
    await db.movie.deleteMany();
    await seedCatalog(db);
    expect(await db.movie.findMany({ orderBy: { id: 'asc' } })).toEqual(first);
  }, 15000);
  it('seeds rated recent films without changing existing records', async () => {
    await db.movie.deleteMany();
    expect(await seedRecent(db)).toBe(250);
    const picks = await request(app).get(
      '/api/movies?collection=editors-picks',
    );
    movieListSchema.parse(picks.body);
    expect(picks.body.pagination.total).toBe(7);
    expect(await db.movie.count({ where: { minimumAge: null } })).toBe(0);
    expect(await db.movie.count({ where: { year: { lt: 2025 } } })).toBe(0);
    for (const movie of picks.body.data) {
      expect(movie.minimumAge).toBe(0);
      expect(movie.backdropUrl).toMatch(/^https:/);
    }
    const id = picks.body.data[0].id;
    await db.movie.update({ where: { id }, data: { editorialPick: false } });
    await seedRecent(db);
    expect(await db.movie.count()).toBe(250);
    expect((await db.movie.findUnique({ where: { id } }))?.editorialPick).toBe(
      false,
    );
  });
});
