import express, { type RequestHandler } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import type { PrismaClient, User } from '@prisma/client';
import {
  registerSchema,
  loginSchema,
  movieInputSchema,
  moviePatchSchema,
  movieQuerySchema,
  idSchema,
  watchlistQuerySchema,
  watchlistPatchSchema,
  watchlistInputSchema,
  chatInputSchema,
  metadataInputSchema,
  moodSuggestionInputSchema,
  newsQuerySchema,
  recommendationInputSchema,
  summaryInputSchema,
  translateInputSchema,
} from '@frame/contracts';
import type { Config } from './config.js';
import { AppError, errorHandler } from './errors.js';
import { authService } from './auth/service.js';
import { moviesService } from './movies/service.js';
import { watchlistService } from './watchlists/service.js';
import { aiService } from './ai/service.js';
import { claudeProvider, type AiProvider } from './ai/provider.js';
import type { LocalModels } from './ai/local.js';
import type { Viewer } from './policy.js';
const publicUser = (user: User) => ({
  id: user.id,
  email: user.email,
  role: user.role,
  dateOfBirth: user.dateOfBirth.toISOString().slice(0, 10),
});
export function createApp(
  db: PrismaClient,
  config: Config,
  // Tests replace these so that no external service is called.
  external: {
    provider?: AiProvider;
    fetch?: typeof fetch;
    models?: LocalModels;
  } = {},
) {
  const app = express();
  const auth = authService(db, config.SESSION_TTL_HOURS);
  const movies = moviesService(db);
  const watchlist = watchlistService(db);
  const ai = aiService(
    movies,
    watchlist,
    external.provider ??
      (config.AI_ENABLED === 'true' ? claudeProvider(config) : undefined),
    external.fetch,
    external.models,
  );
  const cookieName =
    config.NODE_ENV === 'production' ? '__Host-frame_session' : 'frame_session';
    const cookieOptions = {
      httpOnly: true,
      secure: config.NODE_ENV === 'production',
      // The hosted UI and API are separate origins. Secure cross-origin
      // requests require SameSite=None; origin validation still protects
      // state-changing requests.
      sameSite:
        config.NODE_ENV === 'production' ? ('none' as const) : ('lax' as const),
      path: '/',
    };
  const token = (req: express.Request): string | undefined => {
    const value: unknown = req.cookies?.[cookieName];
    return typeof value === 'string' ? value : undefined;
  };
  const viewer = (res: express.Response) =>
    res.locals.viewer as Viewer | undefined;
  const requireUser: RequestHandler = (_req, res, next) => {
    if (!viewer(res))
      throw new AppError(401, 'UNAUTHENTICATED', 'Sign in required');
    next();
  };
  const requireAdmin: RequestHandler = (_req, res, next) => {
    if (viewer(res)?.role !== 'ADMIN')
      throw new AppError(403, 'FORBIDDEN', 'Administrator role required');
    next();
  };
  // Tags films with moods. The server calls it at startup and then regularly.
  app.locals.prepare = ai.prepare;
  app.disable('x-powered-by');
  if (config.TRUST_PROXY === 'true') app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.locals.requestId = randomUUID();
    res.setHeader('X-Request-Id', res.locals.requestId as string);
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(helmet());
  // Same-origin deployment (Vite proxies /api in development). All writes require
  // a trusted Origin, including login/registration, protecting against login CSRF.
  app.use((req, _res, next) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      req.get('origin') !== config.APP_ORIGIN
    )
      throw new AppError(
        403,
        'INVALID_ORIGIN',
        'Trusted Origin header required',
      );
    next();
  });
  // The hosted frontend is a separate Render origin. Keep CORS narrow: only
  // the configured frontend may send credentialed browser requests.
  app.use((req, res, next) => {
    if (req.get('origin') === config.APP_ORIGIN) {
      res.setHeader('Access-Control-Allow-Origin', config.APP_ORIGIN);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });
  app.use(express.json({ limit: '32kb' }), cookieParser());
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) =>
        next(new AppError(429, 'RATE_LIMITED', 'Too many requests')),
    }),
  );
  const authLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new AppError(429, 'RATE_LIMITED', 'Too many authentication attempts'),
      ),
  });
  // Covers every route that can call the model.
  const aiLimit = rateLimit({
    windowMs: 10 * 60_000,
    limit: 20,
    // Without a model these routes cost nothing; the general limit is enough.
    skip: () => !ai.enabled,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req, res) =>
      viewer(res as express.Response)?.id ?? ipKeyGenerator(req.ip ?? ''),
    handler: (_req, _res, next) =>
      next(
        new AppError(
          429,
          'RATE_LIMITED',
          'You’ve asked a lot in a short time. Try again in a few minutes.',
        ),
      ),
  });
  // Translation is free but uses this server's processor.
  const translateLimit = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests')),
  });
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/ready', async (_req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  });
  app.use(async (req, res, next) => {
    res.locals.viewer = await auth.resolve(token(req));
    next();
  });
  app.post('/api/auth/register', authLimit, async (req, res) => {
    const user = await auth.register(registerSchema.parse(req.body));
    const session = await auth.issue(user.id, token(req));
    res.cookie(cookieName, session.token, {
      ...cookieOptions,
      expires: session.expiresAt,
    });
    res.status(201).json({ user: publicUser(user) });
  });
  app.post('/api/auth/login', authLimit, async (req, res) => {
    const input = loginSchema.parse(req.body);
    const user = await auth.login(input.email, input.password);
    const session = await auth.issue(user.id, token(req));
    res.cookie(cookieName, session.token, {
      ...cookieOptions,
      expires: session.expiresAt,
    });
    res.json({ user: publicUser(user) });
  });
  app.post('/api/auth/logout', async (req, res) => {
    await auth.logout(token(req));
    res.clearCookie(cookieName, cookieOptions);
    res.sendStatus(204);
  });
  app.get('/api/auth/me', requireUser, (_req, res) =>
    res.json({ user: publicUser(res.locals.viewer as User) }),
  );
  app.get('/api/movies', async (req, res) => {
    const query = movieQuerySchema.parse(req.query);
    res.json(
      query.search && query.sort === 'relevance'
        ? await ai.search(query, viewer(res))
        : await movies.list(query, viewer(res)),
    );
  });
  app.post('/api/translate', translateLimit, async (req, res) => {
    const { texts, language } = translateInputSchema.parse(req.body);
    res.json(await ai.translate(texts, language));
  });
  app.get('/api/movies/:id', async (req, res) =>
    res.json(await movies.get(idSchema.parse(req.params.id), viewer(res))),
  );
  app.get('/api/movies/:id/similar', async (req, res) =>
    res.json(await ai.similar(idSchema.parse(req.params.id), viewer(res))),
  );
  app.post('/api/movies/:id/summary', aiLimit, async (req, res) =>
    res.json(
      await ai.summary(
        idSchema.parse(req.params.id),
        summaryInputSchema.parse(req.body).spoilers,
        viewer(res),
      ),
    ),
  );
  app.get('/api/news', async (req, res) =>
    res.json(
      await ai.news(newsQuerySchema.parse(req.query).movieId, viewer(res)),
    ),
  );
  app.get('/api/ai/status', (_req, res) => res.json({ enabled: ai.enabled }));
  app.post('/api/ai/chat', aiLimit, async (req, res) =>
    res.json(await ai.chat(chatInputSchema.parse(req.body), viewer(res))),
  );
  app.post('/api/ai/recommendations', aiLimit, async (req, res) =>
    res.json(
      await ai.recommend(
        recommendationInputSchema.parse(req.body),
        viewer(res),
      ),
    ),
  );
  app.post(
    '/api/ai/metadata',
    requireUser,
    requireAdmin,
    aiLimit,
    async (req, res) =>
      res.json(
        await ai.metadata(metadataInputSchema.parse(req.body), viewer(res)!),
      ),
  );
  app.post('/api/ai/moods', requireUser, requireAdmin, async (req, res) =>
    res.json(await ai.suggestMoods(moodSuggestionInputSchema.parse(req.body))),
  );
  app.post('/api/movies', requireUser, requireAdmin, async (req, res) =>
    res.status(201).json(await movies.create(movieInputSchema.parse(req.body))),
  );
  app.patch('/api/movies/:id', requireUser, requireAdmin, async (req, res) =>
    res.json(
      await movies.update(
        idSchema.parse(req.params.id),
        moviePatchSchema.parse(req.body),
      ),
    ),
  );
  app.delete('/api/movies/:id', requireUser, requireAdmin, async (req, res) => {
    await movies.delete(idSchema.parse(req.params.id));
    res.sendStatus(204);
  });
  app.get('/api/watchlist', requireUser, async (req, res) => {
    const q = watchlistQuerySchema.parse(req.query);
    res.json(await watchlist.list(viewer(res)!, q.page, q.pageSize, q.status));
  });
  app.post('/api/watchlist', requireUser, async (req, res) => {
    const input = watchlistInputSchema.parse(req.body);
    await watchlist.add(viewer(res)!, input.movieId);
    res.sendStatus(204);
  });
  app.delete('/api/watchlist/:movieId', requireUser, async (req, res) => {
    await watchlist.remove(viewer(res)!, idSchema.parse(req.params.movieId));
    res.sendStatus(204);
  });
  app.get('/api/watchlist/:movieId', requireUser, async (req, res) =>
    res.json(
      await watchlist.membership(
        viewer(res)!,
        idSchema.parse(req.params.movieId),
      ),
    ),
  );
  app.patch('/api/watchlist/:movieId', requireUser, async (req, res) => {
    await watchlist.update(
      viewer(res)!,
      idSchema.parse(req.params.movieId),
      watchlistPatchSchema.parse(req.body).status,
    );
    res.sendStatus(204);
  });
  app.use((_req, _res, next) =>
    next(new AppError(404, 'NOT_FOUND', 'Route not found')),
  );
  app.use(errorHandler);
  return app;
}
