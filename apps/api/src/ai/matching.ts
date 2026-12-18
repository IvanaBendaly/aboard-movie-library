// Recommendations that work without AI. They also choose which eligible films
// the model is shown, and replace its answer when it is unavailable.
import type { Mood, Movie } from '@frame/contracts';
export interface Match {
  movie: Movie;
  score: number;
  reason: string;
}
const list = new Intl.ListFormat('en', { type: 'conjunction' });
const words = (movie: Movie) =>
  new Set(movie.synopsis.toLowerCase().match(/\p{L}{5,}/gu) ?? []);
const rank = (matches: Match[]) =>
  matches
    .filter((m) => m.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.movie.editorialPick) - Number(a.movie.editorialPick) ||
        b.movie.year - a.movie.year ||
        a.movie.title.localeCompare(b.movie.title),
    );
export function similarTo(movie: Movie, candidates: Movie[]) {
  const text = words(movie);
  return rank(
    candidates
      .filter((m) => m.id !== movie.id)
      .map((candidate) => {
        const genres = candidate.genres.filter((g) => movie.genres.includes(g));
        const director =
          !!movie.director && candidate.director === movie.director;
        const shared = [...words(candidate)].filter((w) => text.has(w)).length;
        return {
          movie: candidate,
          // Shared wording only orders films that already have something real in common.
          score:
            genres.length || director
              ? genres.length * 2 + (director ? 4 : 0) + Math.min(shared, 3) / 2
              : 0,
          reason: director
            ? `Also directed by ${movie.director}`
            : genres.join(' · '),
        };
      }),
  );
}
export function forLibrary(library: Movie[], candidates: Movie[]) {
  const weights = new Map<string, number>();
  for (const genre of library.flatMap((m) => m.genres))
    weights.set(genre, (weights.get(genre) ?? 0) + 1);
  const saved = new Set(library.map((m) => m.id));
  const directors = new Set(library.map((m) => m.director).filter(Boolean));
  return rank(
    candidates
      .filter((m) => !saved.has(m.id))
      .map((movie) => {
        const genres = movie.genres
          .filter((g) => weights.has(g))
          .sort((a, b) => weights.get(b)! - weights.get(a)!);
        const director = directors.has(movie.director);
        return {
          movie,
          score:
            genres.reduce((sum, g) => sum + weights.get(g)!, 0) /
              library.length +
            (director ? 1 : 0),
          reason: director
            ? `You saved another film by ${movie.director}`
            : `You’ve been saving ${list.format(genres.slice(0, 2))}`,
        };
      }),
  );
}
const moods: [RegExp, string[]][] = [
  [/\b(?:fun|laugh|light|silly|cheer|happy|comed)/i, ['Comedy']],
  [/\b(?:cozy|cosy|family|kid|warm|gentle|comfort)/i, ['Family', 'Animated']],
  [/\b(?:love|roman|date)/i, ['Romance']],
  [/\b(?:scar|horror|creep|spook|haunt)/i, ['Horror']],
  [/\b(?:tense|thrill|edge|suspense|dark|twist)/i, ['Thriller', 'Mystery']],
  [/\b(?:sad|cry|moving|emotion|deep|thought|serious)/i, ['Drama']],
  [/\b(?:action|fight|excit|adrenaline|fast)/i, ['Action']],
  [/\b(?:adventur|escape|journey|epic)/i, ['Adventure', 'Fantasy']],
  [/\b(?:space|future|robot|sci-?fi|alien|mind)/i, ['Science Fiction']],
  [/\b(?:music|sing|danc)/i, ['Musical']],
  [
    /\b(?:true|real|history|learn)/i,
    ['Biography', 'Historical', 'Documentary'],
  ],
  [/\b(?:animat|cartoon)/i, ['Animated']],
];
export function moodGenres(mood: string, candidates: Movie[]) {
  const genres = new Set(
    moods.flatMap(([pattern, names]) => (pattern.test(mood) ? names : [])),
  );
  const named = ` ${mood.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')} `;
  for (const genre of new Set(candidates.flatMap((m) => m.genres)))
    if (named.includes(` ${genre.toLowerCase()} `)) genres.add(genre);
  return genres;
}
// Films with every chosen mood come first, then those with some of them.
export function forMoods(chosen: Mood[], candidates: Movie[]) {
  return rank(
    candidates.map((movie) => {
      const shared = chosen.filter((mood) => movie.moods.includes(mood));
      return {
        movie,
        score: shared.length,
        reason: shared.join(' · '),
      };
    }),
  );
}
export function forMood(mood: string, candidates: Movie[]) {
  const genres = moodGenres(mood, candidates);
  const matches = rank(
    candidates.map((movie) => {
      const shared = movie.genres.filter((g) => genres.has(g));
      return {
        movie,
        score: shared.length,
        reason: shared.join(' · '),
      };
    }),
  );
  return matches.length
    ? matches
    : rank(
        candidates.map((movie) => ({
          movie,
          score: movie.editorialPick ? 1 : 0,
          reason: 'From our suggestions',
        })),
      );
}
