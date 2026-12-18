import type { PrismaClient } from '@prisma/client';
import { moviesRepository } from './repository.js';
import { visibility, type Viewer } from '../policy.js';
import { AppError } from '../errors.js';
import { presentForAdmin, presentMovie } from './presenter.js';
import type { MovieInput, MoviePatch, MovieQuery } from '@frame/contracts';
export function moviesService(db: PrismaClient) {
  const repo = moviesRepository(db);
  return {
    async list(query: MovieQuery, viewer?: Viewer) {
      const result = await repo.list(query, viewer);
      return { ...result, data: result.data.map(presentMovie) };
    },
    async eligible(viewer?: Viewer, ids?: string[]) {
      return (await repo.eligible(viewer, ids)).map(presentMovie);
    },
    // Titles this viewer must not be shown. Server-side use only.
    async hiddenTitles(viewer?: Viewer) {
      const visible = new Set(
        (await repo.titles(visibility(viewer))).map((m) => m.id),
      );
      return (await repo.titles({}))
        .filter((m) => !visible.has(m.id))
        .map((m) => m.title);
    },
    async seedKey(id: string, viewer?: Viewer) {
      return (await repo.find(id, viewer))?.seedKey ?? null;
    },
    async untagged() {
      return (await repo.untagged()).map(presentMovie);
    },
    tag: repo.tag,
    async create(input: MovieInput) {
      return presentForAdmin(await repo.create(input));
    },
    async update(id: string, input: MoviePatch) {
      return presentForAdmin(await repo.update(id, input));
    },
    delete: repo.delete,
    async get(id: string, viewer?: Viewer) {
      const movie = await repo.find(id, viewer);
      if (!movie) throw new AppError(404, 'NOT_FOUND', 'Movie not found');
      return viewer?.role === 'ADMIN'
        ? presentForAdmin(movie)
        : presentMovie(movie);
    },
  };
}
