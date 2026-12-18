import type { Movie } from '@prisma/client';
import { moods } from '@frame/contracts';
// Adds what only admins see.
export const presentForAdmin = (movie: Movie) => ({
  ...presentMovie(movie),
  moodsReviewedAt: movie.moodsReviewedAt?.toISOString() ?? null,
});
export function presentMovie(movie: Movie) {
  return {
    id: movie.id,
    title: movie.title,
    year: movie.year,
    director: movie.director,
    genres: movie.genres,
    synopsis: movie.synopsis,
    runtimeMinutes: movie.runtimeMinutes,
    minimumAge: movie.minimumAge,
    posterUrl: movie.posterUrl,
    backdropUrl: movie.backdropUrl,
    artworkCredit: movie.artworkCredit,
    artworkSource: movie.artworkSource,
    editorialPick: movie.editorialPick,
    watchUrl: movie.watchUrl,
    trailerUrl: movie.trailerUrl,
    moods: moods.filter((mood) => movie.moods.includes(mood)),
    keywords: movie.keywords,
    createdAt: movie.createdAt.toISOString(),
    updatedAt: movie.updatedAt.toISOString(),
  };
}
