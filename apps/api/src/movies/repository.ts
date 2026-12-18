import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  Movie,
  MovieInput,
  MoviePatch,
  MovieQuery,
} from '@frame/contracts';
import { visibility, type Viewer } from '../policy.js';
// Moods sent by an admin are a decision, which automatic tagging respects.
const review = (data: MoviePatch) =>
  data.moods ? { moodsReviewedAt: new Date() } : {};
export function moviesRepository(db: PrismaClient) {
  return {
    async list(query: MovieQuery, viewer?: Viewer) {
      const where: Prisma.MovieWhereInput = {
        AND: [
          visibility(viewer),
          {
            ...(query.search
              ? {
                  OR: [
                    { title: { contains: query.search, mode: 'insensitive' } },
                    {
                      director: { contains: query.search, mode: 'insensitive' },
                    },
                  ],
                }
              : {}),
            ...(query.genre ? { genres: { has: query.genre } } : {}),
            ...(query.collection ? { editorialPick: true } : {}),
            ...(query.year ? { year: query.year } : {}),
            ...(query.moods ? { moods: { hasEvery: query.moods } } : {}),
          },
        ],
      };
      const [data, total] = await db.$transaction(
        [
          db.movie.findMany({
            where,
            orderBy: [
              query.sort === 'relevance'
                ? { title: 'asc' }
                : { [query.sort]: query.order },
              { id: 'asc' },
            ],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          }),
          db.movie.count({ where }),
        ],
        { isolationLevel: 'RepeatableRead' },
      );
      return {
        data,
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          total,
          totalPages: Math.ceil(total / query.pageSize),
        },
      };
    },
    find: (id: string, viewer?: Viewer) =>
      db.movie.findFirst({ where: { AND: [{ id }, visibility(viewer)] } }),
    // Everything this viewer may see, for matching and recommendations.
    eligible: (viewer?: Viewer, ids?: string[]) =>
      db.movie.findMany({
        where: {
          AND: [visibility(viewer), ids ? { id: { in: ids } } : {}],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 2000,
      }),
    titles: (where: Prisma.MovieWhereInput) =>
      db.movie.findMany({ where, select: { id: true, title: true } }),
    create: (data: MovieInput) =>
      db.movie.create({ data: { ...data, ...review(data) } }),
    update: (id: string, data: MoviePatch) =>
      db.movie.update({
        where: { id },
        data: {
          ...data,
          ...review(data),
          // Keywords and automatic moods describe the old text.
          ...(data.genres || data.synopsis !== undefined
            ? { taggedAt: null }
            : {}),
        },
      }),
    untagged: () =>
      db.movie.findMany({ where: { taggedAt: null }, take: 2000 }),
    // Skipped if the film was edited, reviewed or deleted while its tags were
    // chosen. Each update checks this itself, so a review can't slip in between.
    async tag(film: Movie, tags: { moods: string[]; keywords: string[] }) {
      const unchanged = { id: film.id, updatedAt: new Date(film.updatedAt) };
      const keywords = {
        keywords: tags.keywords,
        taggedAt: new Date(),
        updatedAt: unchanged.updatedAt,
      };
      await db.movie.updateMany({
        where: { ...unchanged, moodsReviewedAt: null },
        data: { ...keywords, moods: tags.moods },
      });
      await db.movie.updateMany({
        where: { ...unchanged, moodsReviewedAt: { not: null } },
        data: keywords,
      });
    },
    delete: (id: string) => db.movie.delete({ where: { id } }),
  };
}
