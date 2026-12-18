// Keywords and moods, from an open-source language model that runs on this
// server. Keywords are the phrases closest in meaning to the whole text.
import { moods, type Mood } from '@frame/contracts';
import type { LocalModels } from './local.js';
interface Film {
  genres: string[];
  synopsis: string;
}
// What each mood feels like, and the genres that suggest it. The first list is
// enough by itself; the second needs support from the film's own keywords.
const meanings: Record<
  Mood,
  { like: string[]; genres: string[]; maybe: string[] }
> = {
  Cozy: {
    like: ['cozy', 'warm and gentle', 'comforting', 'christmas at home'],
    genres: [],
    maybe: ['Family', 'Romance', 'Animated', 'Comedy'],
  },
  Funny: {
    like: ['funny', 'comedy', 'makes you laugh'],
    genres: ['Comedy'],
    maybe: ['Family', 'Animated'],
  },
  'Feel-good': {
    like: ['happy and uplifting', 'friendship', 'joyful'],
    genres: ['Family'],
    maybe: ['Comedy', 'Romance', 'Musical', 'Sports'],
  },
  Romantic: {
    like: ['romantic', 'love story', 'falling in love'],
    genres: ['Romance'],
    maybe: [],
  },
  Exciting: {
    like: ['exciting action', 'fight and battle', 'chase and explosions'],
    genres: ['Action'],
    maybe: ['Adventure', 'Thriller', 'Science Fiction', 'Sports'],
  },
  Adventurous: {
    like: ['adventure', 'journey to unknown lands', 'quest'],
    genres: ['Adventure'],
    maybe: ['Fantasy', 'Animated', 'Action', 'Family'],
  },
  Tense: {
    like: ['tense and suspenseful', 'danger', 'race against time'],
    genres: ['Thriller'],
    maybe: ['Crime', 'Horror', 'Mystery', 'Action', 'War'],
  },
  Scary: {
    like: ['scary', 'horror', 'ghosts and monsters'],
    genres: ['Horror'],
    maybe: [],
  },
  Dark: {
    like: ['dark and disturbing', 'murder and crime', 'violent revenge'],
    genres: ['Crime'],
    maybe: ['Horror', 'Thriller', 'War', 'Drama'],
  },
  Mysterious: {
    like: ['mysterious', 'hidden secret', 'investigation'],
    genres: ['Mystery'],
    maybe: ['Thriller', 'Crime', 'Horror', 'Science Fiction', 'Fantasy'],
  },
  Moving: {
    like: ['sad', 'emotional', 'grief and loss', 'family tragedy', 'cry'],
    genres: [],
    maybe: ['Drama', 'Romance', 'Biography', 'War'],
  },
  'Thought-provoking': {
    like: ['thoughtful and serious', 'politics and society', 'history'],
    genres: ['Documentary', 'Historical'],
    maybe: ['Drama', 'Biography', 'Science Fiction', 'War'],
  },
  Inspiring: {
    like: ['inspiring', 'overcoming hardship', 'becoming a champion'],
    genres: ['Sports'],
    maybe: ['Biography', 'Drama', 'Documentary', 'Historical'],
  },
  Magical: {
    like: ['magical', 'wizards and fairy tales', 'mythical creatures'],
    genres: ['Fantasy'],
    maybe: ['Animated', 'Family'],
  },
  Futuristic: {
    like: ['futuristic', 'space and aliens', 'robots and technology'],
    genres: ['Science Fiction'],
    maybe: [],
  },
  Musical: {
    like: ['musical', 'songs and singing', 'concert'],
    genres: ['Musical'],
    maybe: ['Documentary', 'Biography'],
  },
};
const filler = new Set(
  'a about across after again alone along around different finds find long same sent she quite against all also an and another any are as at back be because been before being between both but by can come comes could did do does down during each even ever every few film first for from get gets go goes had has have he her him his how i if in into is it its just last like look looks made make makes many may me more most movie must my never new no not now of off old on once one only or other our out over own people some someone something story such take takes than that the their them then there these they this those three through time to too two under until up very want was watch way we were what when where which while who whose will with without would year years you your'.split(
    ' ',
  ),
);
export const isFiller = (word: string) => filler.has(word);
export const cosine = (a: number[], b: number[]) =>
  a.reduce((sum, value, i) => sum + value * b[i]!, 0);
// One and two word phrases. Names are skipped: they say little about a film.
export function phrases(text: string) {
  const found = new Set<string>();
  for (const part of text.split(/[^\p{L}\p{M}\p{N}'’\s-]+/u)) {
    const words = part.split(/\s+/).map((word, i) => {
      const plain = word.replace(/^['’-]+|['’]s?$|['’-]+$/gu, '');
      const name = i > 0 && /^\p{Lu}/u.test(plain);
      return plain.length > 2 && !name && !filler.has(plain.toLowerCase())
        ? plain.toLowerCase()
        : null;
    });
    words.forEach((word, i) => {
      if (!word) return;
      found.add(word);
      if (words[i + 1]) found.add(`${word} ${words[i + 1]}`);
    });
  }
  return [...found].slice(0, 60);
}
export function tagger(models: LocalModels) {
  let anchors: Promise<number[][][]> | undefined;
  const loadAnchors = () =>
    (anchors ??= (async () => {
      const vectors = await models.embed(
        moods.flatMap((m) => meanings[m].like),
      );
      return moods.map((m) => vectors.splice(0, meanings[m].like.length));
    })().catch((error) => {
      anchors = undefined;
      throw error;
    }));
  // The phrases nearest to the text, skipping ones that repeat each other.
  async function keywords(text: string, limit = 5) {
    const options = phrases(text);
    if (!options.length) return [];
    const [whole, ...vectors] = await models.embed([text, ...options]);
    const ranked = options
      .map((phrase, i) => ({ phrase, vector: vectors[i]! }))
      .sort((a, b) => cosine(b.vector, whole!) - cosine(a.vector, whole!));
    const kept: typeof ranked = [];
    for (const option of ranked)
      if (
        kept.length < limit &&
        kept.every((other) => cosine(other.vector, option.vector) < 0.75)
      )
        kept.push(option);
    return kept;
  }
  // How close the nearest of these vectors comes to each mood.
  async function closeness(vectors: number[][]) {
    const all = await loadAnchors();
    return moods.map((mood, i) => ({
      mood,
      score: Math.max(
        0,
        ...vectors.flatMap((v) => all[i]!.map((anchor) => cosine(v, anchor))),
      ),
    }));
  }
  return {
    async film({ genres, synopsis }: Film) {
      const found = await keywords(synopsis);
      const scores = await closeness(found.map((k) => k.vector));
      const tags = scores
        .map(({ mood, score }) => {
          const { genres: sure, maybe } = meanings[mood];
          return {
            mood,
            score: sure.some((g) => genres.includes(g))
              ? score + 1
              : maybe.some((g) => genres.includes(g)) && score >= 0.5
                ? score
                : 0,
          };
        })
        .filter((tag) => tag.score)
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);
      return {
        keywords: found.map((k) => k.phrase),
        moods: tags.map((tag) => tag.mood),
      };
    },
    // The moods someone describes in their own words, in any language.
    async request(text: string) {
      const found = await keywords(text, 8);
      const scores = (await closeness(found.map((k) => k.vector))).sort(
        (a, b) => b.score - a.score,
      );
      const best = scores[0]?.score ?? 0;
      return scores
        .filter(({ score }) => score >= 0.6 && score >= best - 0.3)
        .slice(0, 4)
        .map(({ mood }) => mood);
    },
  };
}
