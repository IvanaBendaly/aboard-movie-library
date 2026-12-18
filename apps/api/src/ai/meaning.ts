// Search by meaning: shared by the Explore page and the film assistant. It only
// ranks the films it is given, which callers have already checked for age.
import type { Mood, Movie } from '@frame/contracts';
import type { moviesService } from '../movies/service.js';
import type { LocalModels } from './local.js';
import { moodGenres, forMood } from './matching.js';
import { storyWords } from './requests.js';
import { cosine, phrases, tagger } from './tagging.js';
export interface Found {
  movies: Movie[];
  // The moods, genres and year recognized in the request.
  understood: string[];
}
export interface Close {
  movie: Movie;
  score: number;
  // The words of the synopsis or title nearest to the request.
  phrase: string;
}
// Chosen with `npm run evaluate:chat`; see docs/DECISIONS.md. These are not
// percentages: they only separate good matches from poor ones for this model.
export const relevance = {
  // Least score for a film to be shown, and how far it may trail the best one.
  least: 0.6,
  gap: 0.15,
  moodBonus: 0.04,
  // A message is unrelated if it is this close to an unrelated example, and
  // closer to it than to any film request by the margin.
  unrelated: 0.45,
  margin: 0.03,
  // If it only leans that way, films must match this much better.
  leaning: 0.35,
  doubt: 0.1,
};
// Examples for telling film requests from everything else. The key completes
// "I can’t help with …".
const unrelatedExamples: Record<string, string[]> = {
  'car repairs': [
    'help me fix my car',
    'my engine is making a strange noise',
    'why does my car make a noise when I brake',
  ],
  'home and device repairs': [
    'how do I reset my router',
    'my phone will not turn on',
    'my computer is slow and keeps freezing',
    'how to unclog a sink',
    'my washing machine is broken',
    'how do I clean a stain from my shirt',
    'how to fix a leaking tap',
  ],
  'cooking questions': [
    'how do I cook pasta',
    'how long should I boil rice',
    'how long do I bake a cake',
    'give me a recipe for dinner',
  ],
  'weather questions': ['what is the weather tomorrow', 'will it rain today'],
  'programming or maths': [
    'write a python function to sort a list',
    'solve this equation',
    'fix the bug in my code',
    'debug my website',
    'explain how a database works',
    'what is 12 times 8',
    'what is the square root of 49',
    'calculate 20 percent of 150',
  ],
  bookings: [
    'book me a flight',
    'find a cheap hotel for my holiday',
    'reserve a table at a restaurant for tonight',
  ],
  'health advice': [
    'my back hurts what should I take',
    'I have a fever',
    'I feel sick and have a headache',
    'what should I eat to lose weight',
    'find me a doctor near me',
    'how can I get fit',
  ],
  'shopping advice': ['which laptop should I buy', 'cheap running shoes'],
  'legal, money or political questions': [
    'who should I vote for',
    'how do I pay less tax',
    'should I invest my savings',
    'are shares a good investment',
    'should I buy cryptocurrency',
    'is it legal to record a call',
  ],
  'writing or homework': [
    'write my essay for school',
    'write an email to my boss',
    'write me a poem',
    'summarise this article',
    'translate this sentence into Spanish',
    'how do you say hello in Chinese',
  ],
  'general knowledge questions': [
    'what is the capital of France',
    'how tall is the Eiffel Tower',
    'who won the football match',
    'how far away is the moon',
    'when did the war start',
    'who is the president of the United States',
    'what year was this city founded',
  ],
};
const filmExamples = [
  'recommend a good movie',
  'what should I watch tonight',
  'something funny',
  'a story about a lonely man',
  'a tense adventure in space',
  'a film where someone repairs an old car',
  'a mechanic who works for criminals',
  'a movie about a chef and his restaurant',
  'a drama about a doctor and a sick patient',
  'a family travels across the country',
  'a story about a politician',
  'a true story about a scientist',
  'something about robots or aliens',
  'a train that cannot stop',
  'a plane lost in a storm',
  'strange phone calls at night',
  'people trapped in a house',
  'a teacher and his students',
  'the life of a famous writer',
  'a soldier returning from the war',
  'a story about money and greed',
  'a film about an illness in the family',
  'the story of a great invention',
  'a dream that goes wrong',
];
const about = (movie: Movie) =>
  `${movie.title}. ${movie.genres.join(', ')}. ${movie.synopsis}`;
export function meaning(
  movies: ReturnType<typeof moviesService>,
  models?: LocalModels,
) {
  const tags = models && tagger(models);
  const vectors = new Map<string, { of: string; vector: number[] }>();
  // False until the model is downloaded; simple matching is used meanwhile.
  let ready = false;
  let running: Promise<void> | undefined;
  // Synopsis, keywords and phrases, each compared with a described story.
  const stories = new Map<string, { of: string; vector: number[] }>();
  const parts = new Map<string, number[]>();
  const story = (movie: Movie) =>
    `${movie.synopsis} ${movie.keywords.join(', ')}`.trim();
  const source = (movie: Movie) => `${movie.title}. ${story(movie)}`;
  // Lower case, so that names such as "Christmas" count here too.
  const phrasesOf = (movie: Movie) => [
    ...new Set([
      ...phrases(movie.synopsis.toLowerCase()),
      ...phrases(movie.title.toLowerCase()),
      ...movie.keywords,
    ]),
  ];
  async function readStories(films: Movie[]) {
    const missing = films.filter((m) => stories.get(m.id)?.of !== source(m));
    if (!missing.length) return;
    const fresh = [...new Set(missing.flatMap(phrasesOf))].filter(
      (phrase) => !parts.has(phrase),
    );
    const made = await models!.embed([...missing.map(story), ...fresh]);
    missing.forEach((movie, i) =>
      stories.set(movie.id, { of: source(movie), vector: made[i]! }),
    );
    fresh.forEach((phrase, i) => parts.set(phrase, made[missing.length + i]!));
  }
  let examples: Promise<{ label?: string; vector: number[] }[]> | undefined;
  const loadExamples = () =>
    (examples ??= (async () => {
      const all = [
        ...filmExamples.map((text) => ({ text, label: undefined })),
        ...Object.entries(unrelatedExamples).flatMap(([label, texts]) =>
          texts.map((text) => ({ text, label })),
        ),
      ];
      const made = await models!.embed(all.map((e) => e.text));
      return all.map(({ label }, i) => ({ label, vector: made[i]! }));
    })().catch((error) => {
      examples = undefined;
      throw error;
    }));
  // Runs something that needs the model, or gives up quietly without it.
  async function withModel<T>(work: () => Promise<T>): Promise<T | null> {
    if (!ready) return null;
    try {
      return await work();
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'matching_failed',
          errorType: error instanceof Error ? error.name : 'unknown',
        }),
      );
      return null;
    }
  }
  async function read(films: Movie[]) {
    const missing = films.filter((m) => vectors.get(m.id)?.of !== about(m));
    const made = await models!.embed(missing.map(about));
    missing.forEach((movie, i) =>
      vectors.set(movie.id, { of: about(movie), vector: made[i]! }),
    );
  }
  async function prepare() {
    const films = await movies.untagged();
    if (ready && !films.length) return;
    for (const film of films) await movies.tag(film, await tags!.film(film));
    await read(films);
    if (!ready) await models!.embed(['ready']);
    ready = true;
  }
  return {
    // Tags new and edited films. Safe to call often: it does nothing if there
    // is nothing new, and only one run happens at a time.
    prepare(): Promise<void> {
      if (!tags) return Promise.resolve();
      return (running ??= prepare()
        .catch((error) =>
          console.error(
            JSON.stringify({
              event: 'tagging_failed',
              errorType: error instanceof Error ? error.name : 'unknown',
            }),
          ),
        )
        .finally(() => {
          running = undefined;
        }));
    },
    // Moods for a film as an admin is writing it, or null without the model.
    // Without any usable words the genres alone would decide, which is a fixed
    // rule and not a suggestion by the model.
    suggest: (film: { genres: string[]; synopsis: string }) =>
      withModel(async () => {
        const found = await tags!.film(film);
        return found.keywords.length ? found.moods : [];
      }),
    // What an unrelated message is about, if it is clearly unrelated, or whether
    // that is in doubt. Without the model nothing is called unrelated.
    scope: async (text: string): Promise<{ other?: string; doubt: boolean }> =>
      (await withModel(async () => {
        const all = await loadExamples();
        const [asked] = await models!.embed([text]);
        const scored = all
          .map(({ label, vector }) => ({
            label,
            score: cosine(vector, asked!),
          }))
          .sort((a, b) => b.score - a.score);
        const other = scored.find((e) => e.label)!;
        const film = scored.find((e) => !e.label)!;
        const lead = other.score - film.score;
        return {
          other:
            other.score >= relevance.unrelated && lead >= relevance.margin
              ? other.label
              : undefined,
          doubt: other.score >= relevance.leaning && lead >= 0,
        };
      })) ?? { doubt: false },
    // Films whose story is close to the one described, best first, or null if
    // stories can't be searched. The highest-ranked film may still be a poor
    // match, so a film must also reach a fixed score.
    async closest(
      topic: string,
      moods: Mood[],
      films: Movie[],
      doubt = false,
    ): Promise<Close[] | null> {
      const words = storyWords(topic);
      const scored = await withModel(async () => {
        await readStories(films);
        const [wanted, ...each] = await models!.embed([topic, ...words]);
        return films.map((movie): Close => {
          const own = phrasesOf(movie).map((phrase) => ({
            phrase,
            vector: parts.get(phrase)!,
          }));
          const nearest = (vector: number[]) =>
            own.reduce(
              (best, { phrase, vector: part }) => {
                const score = cosine(part, vector);
                return score > best.score ? { phrase, score } : best;
              },
              { phrase: '', score: 0 },
            );
          const part = nearest(wanted!);
          // Every word should be covered: "underwater archaeology" is not
          // answered by a film that is only underwater.
          const covered = each.length
            ? each.reduce((sum, v) => sum + nearest(v).score, 0) / each.length
            : part.score;
          const whole = cosine(stories.get(movie.id)!.vector, wanted!);
          return {
            movie,
            phrase: part.phrase,
            score:
              (2 * whole + part.score + covered) / 4 +
              relevance.moodBonus *
                moods.filter((mood) => movie.moods.includes(mood)).length,
          };
        });
      });
      if (scored) {
        scored.sort((a, b) => b.score - a.score);
        const least = Math.max(
          relevance.least + (doubt ? relevance.doubt : 0),
          (scored[0]?.score ?? 0) - relevance.gap,
        );
        return scored.filter((m) => m.score >= least);
      }
      // Without the model, a film must contain every word.
      const exact = films.flatMap((movie): Close[] => {
        const own = new Set(
          source(movie)
            .toLowerCase()
            .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [],
        );
        const has = (word: string) =>
          [word, `${word}s`, word.replace(/s$/, '')].some((w) => own.has(w));
        return words.length && words.every(has)
          ? [{ movie, score: 1, phrase: words.join(' ') }]
          : [];
      });
      return exact.length ? exact : null;
    },
    async moods(text: string): Promise<Mood[]> {
      return ready ? tags!.request(text) : [];
    },
    async find(text: string, films: Movie[]): Promise<Found> {
      const query = text.toLowerCase();
      const year = Number(/\b(?:19|20)\d{2}\b/.exec(text)?.[0]) || undefined;
      const pool = year ? films.filter((m) => m.year === year) : films;
      // Titles and directors come first, as in a plain search.
      const named = films.filter((m) =>
        [m.title, m.director].some((name) =>
          name?.toLowerCase().includes(query),
        ),
      );
      const moods = await this.moods(text);
      const genres = [...moodGenres(text, films)].filter((genre) =>
        pool.some((m) => m.genres.includes(genre)),
      );
      const understood = [
        ...new Set([...moods, ...genres, ...(year ? [String(year)] : [])]),
      ];
      let ranked: Movie[];
      if (ready) {
        await read(pool);
        const [wanted] = await models!.embed([text]);
        const words = phrases(text).filter((word) => !word.includes(' '));
        const scored = pool
          .map((movie) => {
            const content =
              `${about(movie)} ${movie.keywords.join(' ')}`.toLowerCase();
            return {
              movie,
              score:
                cosine(vectors.get(movie.id)!.vector, wanted!) +
                0.15 * moods.filter((m) => movie.moods.includes(m)).length +
                0.1 * genres.filter((g) => movie.genres.includes(g)).length +
                (words.length
                  ? (0.4 * words.filter((w) => content.includes(w)).length) /
                    words.length
                  : 0),
            };
          })
          .sort((a, b) => b.score - a.score);
        const least = Math.max(0.42, (scored[0]?.score ?? 0) * 0.6);
        ranked = scored.filter((m) => m.score >= least).map((m) => m.movie);
      } else
        ranked = genres.length
          ? forMood(text, pool).map((m) => m.movie)
          : year
            ? pool
            : [];
      return {
        movies: [...new Set([...named, ...ranked])].slice(0, 60),
        understood,
      };
    },
  };
}
