import type { PrismaClient, LibraryStatus } from '@prisma/client';
import { visibility, type Viewer } from '../policy.js';
import { AppError } from '../errors.js';
import { presentMovie } from '../movies/presenter.js';
export function watchlistService(db: PrismaClient) {
  return {
    async list(
      viewer: Viewer,
      page: number,
      pageSize: number,
      status?: LibraryStatus,
    ) {
      const where = {
        userId: viewer.id,
        movie: visibility(viewer),
        ...(status ? { status } : {}),
      };
      const [rows, total] = await db.$transaction(
        [
          db.watchlistEntry.findMany({
            where,
            include: { movie: true },
            orderBy: [{ createdAt: 'desc' }, { movieId: 'asc' }],
            skip: (page - 1) * pageSize,
            take: pageSize,
          }),
          db.watchlistEntry.count({ where }),
        ],
        { isolationLevel: 'RepeatableRead' },
      );
      return {
        data: rows.map((row) => ({
          movie: presentMovie(row.movie),
          addedAt: row.createdAt.toISOString(),
          status: row.status,
        })),
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      };
    },
    async add(viewer: Viewer, movieId: string) {
      await db.$transaction(async (tx) => {
        const movie = await tx.movie.findFirst({
          where: { AND: [{ id: movieId }, visibility(viewer)] },
        });
        if (!movie) throw new AppError(404, 'NOT_FOUND', 'Movie not found');
        await tx.watchlistEntry.upsert({
          where: { userId_movieId: { userId: viewer.id, movieId } },
          create: { userId: viewer.id, movieId },
          update: {},
        });
      });
    },
    async remove(viewer: Viewer, movieId: string) {
      await db.watchlistEntry.deleteMany({
        where: { userId: viewer.id, movieId },
      });
    },
    async membership(viewer: Viewer, movieId: string) {
      const movie = await db.movie.findFirst({
        where: { AND: [{ id: movieId }, visibility(viewer)] },
      });
      if (!movie) throw new AppError(404, 'NOT_FOUND', 'Movie not found');
      const entry = await db.watchlistEntry.findUnique({
        where: { userId_movieId: { userId: viewer.id, movieId } },
      });
      return { status: entry?.status ?? null };
    },
    async update(viewer: Viewer, movieId: string, status: LibraryStatus) {
      const result = await db.watchlistEntry.updateMany({
        where: { userId: viewer.id, movieId, movie: visibility(viewer) },
        data: { status },
      });
      if (!result.count)
        throw new AppError(404, 'NOT_FOUND', 'Library entry not found');
    },
  };
}
