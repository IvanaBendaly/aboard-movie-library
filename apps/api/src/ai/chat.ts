// The free film assistant: searches the catalog and answers with fixed wording.
// It is given only films this viewer may see, so it cannot hint at others.
import type {
  ChatInput,
  ChatResponse,
  Movie,
  NewsItem,
} from '@frame/contracts';
import type { Viewer } from '../policy.js';
import type { meaning } from './meaning.js';
import { forLibrary, similarTo } from './matching.js';
import {
  combine,
  describeLimits,
  isEmpty,
  meets,
  readRequest,
  smallTalk,
  withoutSmallTalk,
  type SmallTalk,
  type Unclear,
  type Wish,
} from './requests.js';
import { asksAbout, normalizeTitle } from './text.js';
const shelf = 6;
const purpose =
  'I can help you discover films by story, genre or mood. Try “something scary”, “a heist that goes wrong” or “a comedy under 100 minutes”.';
const questions: Record<Unclear, string> = {
  runtime:
    'How long should it be? For example, “under 100 minutes” or “over two hours”.',
  years:
    'Which release years do you mean? For example, “from 2025” or “before 2026”.',
  exclusion:
    'I can leave out a genre or a mood, but I’m not sure what to leave out here. Try “no horror” or “nothing sad”.',
  change:
    'What should be different? You can name a genre, a mood, a release year or a maximum length.',
  conflict:
    'Those limits contradict each other, so no film could match. Which one matters most?',
  newest: 'Those are already the newest films available to you.',
};
const courtesies: Record<SmallTalk, string> = {
  hello: `Hello! ${purpose}`,
  thanks: 'You’re welcome! Ask me any time for another story, genre or mood.',
  ok: 'Great! To keep looking, tell me a genre, a mood or a maximum length.',
  no: 'No problem. I’m here if you’d like another suggestion.',
  bye: 'Goodbye! Enjoy your film.',
};
interface Found {
  movies: Movie[];
  // Why each film matched, from its own details.
  reasons: Record<string, string>;
}
// Films someone named by director: the full name, or "films by Nolan".
function byDirector(text: string, films: Movie[]) {
  const asked = ` ${normalizeTitle(text)} `;
  return films.filter((movie) =>
    (movie.director ?? '').split(',').some((name) => {
      const director = normalizeTitle(name);
      if (!director) return false;
      const last = director.split(' ').at(-1)!;
      return (
        asked.includes(` ${director} `) ||
        asked.trim() === last ||
        new RegExp(` (?:by|from|directed by|director) ${last} `).test(asked)
      );
    }),
  );
}
export function freeChat({
  eligible: read,
  library,
  news,
  catalog,
}: {
  eligible: (viewer?: Viewer) => Promise<Movie[]>;
  library: (viewer: Viewer) => Promise<Movie[]>;
  news: (film: Movie | undefined, viewer?: Viewer) => Promise<NewsItem[]>;
  catalog: ReturnType<typeof meaning>;
}) {
  return async (input: ChatInput, viewer?: Viewer): Promise<ChatResponse> => {
    const answer = (
      reply: string,
      found: Movie[] = [],
      reasons?: Found['reasons'],
      sources: NewsItem[] = [],
    ): ChatResponse => ({
      reply,
      source: 'catalog',
      movies: found.slice(0, shelf),
      ...(reasons ? { reasons } : {}),
      sources,
    });
    const written = input.messages
      .filter((m) => m.role === 'user')
      .map((m) => m.content);
    const courtesy = smallTalk(written.at(-1)!);
    if (courtesy) return answer(courtesies[courtesy]);
    const eligible = await read(viewer);
    const titled = (question: string) =>
      eligible
        .filter((m) => asksAbout(question, m.title))
        .sort((a, b) => b.title.length - a.title.length)[0];
    const asked = written
      .filter((question) => !smallTalk(question))
      .map((question) =>
        titled(question) ? question : withoutSmallTalk(question),
      );
    const text = asked.at(-1)!;
    const film = titled(text);
    if (
      /\b(?:news|headlines?)\b(?! (?:anchor|reporter|presenter|room|crew|team))/i.test(
        text,
      )
    ) {
      const items = await news(film, viewer);
      return answer(
        items.length
          ? `Recent headlines about ${film ? `"${film.title}"` : 'films in your catalog'}. They may contain spoilers.`
          : 'I couldn’t find any recent headlines.',
        film ? [film] : [],
        undefined,
        items,
      );
    }
    if (
      !film &&
      /\b(?:my|the) (?:library|watch ?list|saved)\b|\b(?:i|i’ve|i've) (?:save|saved|watch|watched)\b|^\W*(?:library|watchlist)\W*$/i.test(
        text,
      )
    ) {
      if (!viewer) return answer('Sign in and I can look at your library.');
      const saved = await library(viewer);
      return saved.length
        ? answer(
            'Based on what you’ve saved, you might like these.',
            forLibrary(saved, eligible).map((m) => m.movie),
          )
        : answer('Your library is empty. Save a few films first.');
    }
    const released = eligible.map((m) => m.year);
    const newest = Math.max(0, ...released);
    const genres = [...new Set(eligible.flatMap((m) => m.genres))];
    const understand = (question: string): Wish => {
      const like = titled(question);
      // Numbers and genres in a title are not limits ("Toy Story 5").
      const rest = like
        ? question.replace(new RegExp(escape(like.title), 'iu'), ' ')
        : question;
      const wish = readRequest(rest, genres, {
        from: Math.min(...released),
        to: newest,
      });
      return like ? { ...wish, topic: '', genres: [], moods: [], like } : wish;
    };
    const latest = understand(text);
    if (latest.topic || isEmpty(latest)) {
      const people = byDirector(text, eligible);
      const films = people.filter((m) =>
        meets(m, { ...latest, topic: '', moods: [] }),
      );
      if (people.length && !latest.unclear)
        return films.length
          ? answer(
              `Films in your catalog directed by ${films[0]!.director}.`,
              films,
            )
          : answer('None of that director’s films here meet those limits.');
      const { other } = await catalog.scope(text);
      if (other)
        return answer(
          `I’m FRAME’s film assistant, so I can’t help with ${other}. I can help you discover films by story, genre or mood.`,
        );
    }
    // Earlier messages count only if they were about films.
    const earlier: Wish[] = [];
    for (const question of asked.slice(0, -1)) {
      const wish = understand(question);
      if (!wish.topic || wish.like || !(await catalog.scope(question)).other)
        earlier.push(wish);
    }
    const wish = combine([...earlier, latest], newest);
    if (wish.unclear) return answer(questions[wish.unclear]);
    if (isEmpty(wish))
      // "What should I watch tonight?"
      return /\b(?:watch|see|movies?|films?|suggest|recommend|surprise)\b/i.test(
        text,
      )
        ? answer(
            'Here are a few suggestions featured in FRAME. Tell me a genre, a mood or a maximum length to narrow them down.',
            eligible.filter((m) => m.editorialPick),
          )
        : answer(purpose);
    if (
      (wish.without.length || wish.withoutMoods.length) &&
      isEmpty({ ...wish, without: [], withoutMoods: [] })
    )
      return answer(
        `I’ll leave that out. What would you like instead? ${purpose}`,
      );
    const details = describeLimits(wish).join(', ');
    const { doubt } = latest.topic
      ? await catalog.scope(text)
      : { doubt: false };
    const search = async (wanted: Wish): Promise<Found | null> => {
      const pool = eligible.filter((m) => meets(m, wanted));
      const why = (movie: Movie, more: string[] = []) =>
        [
          ...wanted.genres
            .flat()
            .filter((genre) => movie.genres.includes(genre)),
          ...wanted.moods.filter((mood) => movie.moods.includes(mood)),
          ...(wanted.runtime ? [`${movie.runtimeMinutes} min`] : []),
          ...more,
        ].join(' · ');
      const found = (matches: { movie: Movie; more?: string[] }[]): Found => ({
        movies: matches.map((m) => m.movie),
        reasons: Object.fromEntries(
          matches
            .slice(0, shelf)
            .map(({ movie, more }) => [movie.id, why(movie, more)] as const)
            .filter(([, reason]) => reason),
        ),
      });
      if (wanted.like)
        return found(
          similarTo(wanted.like, pool).map(({ movie, reason }) => ({
            movie,
            more: [reason],
          })),
        );
      if (wanted.topic) {
        const close = await catalog.closest(
          wanted.topic,
          wanted.moods,
          pool,
          doubt,
        );
        return (
          close &&
          found(
            close.map(({ movie, phrase }) => ({
              movie,
              more: phrase ? [`Matches “${phrase}”`] : [],
            })),
          )
        );
      }
      return found(
        pool
          .filter((m) => wanted.moods.every((mood) => m.moods.includes(mood)))
          .sort(
            (a, b) =>
              Number(b.editorialPick) - Number(a.editorialPick) ||
              b.year - a.year,
          )
          .map((movie) => ({ movie })),
      );
    };
    const found = await search(wish);
    if (!found)
      return answer(
        `I can’t search by story right now. ${details ? `I understood: ${details}. ` : ''}Try only a genre, a mood, a release year or a maximum length.`,
      );
    if (wish.like && latest.like)
      return answer(
        `"${wish.like.title}" (${wish.like.year})${wish.like.director ? `, directed by ${wish.like.director}` : ''}. ${wish.like.synopsis}\n\n${found.movies.length ? `Here it is, with similar films${details ? ` (${details})` : ''}.` : 'I found no similar films available to you.'}`,
        [wish.like, ...found.movies],
        found.reasons,
      );
    if (found.movies.length)
      return answer(
        wish.like
          ? `Films similar to "${wish.like.title}" (${details}).`
          : wish.topic
            ? `These come closest to the story you described${details ? ` (${details})` : ''}.`
            : `Films in your catalog that match: ${details}.`,
        found.movies,
        found.reasons,
      );
    // Suggest dropping the first limit that would give this viewer a result.
    const looser: [boolean, Partial<Wish>, string][] = [
      [!!wish.runtime, { runtime: undefined }, 'the length limit'],
      [!!wish.years, { years: undefined }, 'the release year'],
      [wish.age !== undefined, { age: undefined }, 'the age limit'],
      [
        !!(wish.without.length || wish.withoutMoods.length),
        { without: [], withoutMoods: [] },
        'what you left out',
      ],
      [!!wish.moods.length, { moods: [] }, 'the mood'],
      [!!wish.genres.length, { genres: [] }, 'the genre'],
      [!!wish.topic, { topic: '' }, 'the story'],
    ];
    let hint =
      'I only help with discovering films, so try describing the story more broadly, or name a genre or mood.';
    for (const [set, change, name] of looser) {
      const next = { ...wish, ...change };
      if (!set || isEmpty(next)) continue;
      if ((await search(next))?.movies.length) {
        hint = `I do have matches if you drop ${name}.`;
        break;
      }
    }
    return answer(
      `I couldn’t find a close match${details ? ` for ${details}` : ''} in the films available to you. ${hint}${viewer ? '' : ' Signing in shows every film for your age.'}`,
    );
  };
}
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
