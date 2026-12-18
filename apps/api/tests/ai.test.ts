import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { movieQuerySchema, type Movie } from '@frame/contracts';
import {
  asksAbout,
  mentions,
  namesHidden,
  similarity,
} from '../src/ai/text.js';
import {
  forLibrary,
  forMood,
  forMoods,
  moodGenres,
  similarTo,
} from '../src/ai/matching.js';
import { aiSources, readFeed } from '../src/ai/sources.js';
import { claudeProvider, readOutput } from '../src/ai/provider.js';
import { readConfig } from '../src/config.js';
import { phrases, tagger } from '../src/ai/tagging.js';
import { translator } from '../src/ai/translate.js';
import { fakeModels } from './models.js';
const film = (title: string, genres: string[], more: Partial<Movie> = {}) =>
  ({
    id: title,
    title,
    year: 2026,
    director: null,
    genres,
    synopsis: '',
    editorialPick: false,
    moods: [],
    keywords: [],
    ...more,
  }) as Movie;
describe('title matching', () => {
  it('finds whole titles and ignores everyday words', () => {
    expect(mentions('Where is Toy Story 5 now?', 'Toy Story 5')).toBe(true);
    expect(mentions('Toy Story 50 announced', 'Toy Story 5')).toBe(false);
    expect(mentions('We live in Hope of a sequel', 'Hope')).toBe(false);
    expect(mentions('Reviews for ‘Hope’ are in', 'Hope')).toBe(true);
    expect(mentions('Hope (2026) opens soon', 'Hope')).toBe(true);
    expect(mentions('Don’t Say Good Luck', "Don't Say Good Luck")).toBe(true);
  });
  it('detects hidden films without tripping on longer visible titles', () => {
    expect(namesHidden('Try "Scream 7"', ['Scream 7'], [])).toBe(true);
    const visible = ['The Runner Up'];
    expect(namesHidden('See The Runner Up', ['The Runner'], visible)).toBe(
      false,
    );
    expect(
      namesHidden('The Runner Up or The Runner', ['The Runner'], visible),
    ).toBe(true);
  });
  it('recognizes the film a question is about', () => {
    expect(asksAbout('is toy story 5 any good?', 'Toy Story 5')).toBe(true);
    expect(asksAbout('Tell me about Hope', 'Hope')).toBe(true);
    expect(asksAbout('hope', 'Hope')).toBe(true);
    expect(asksAbout('I hope for a comedy', 'Hope')).toBe(false);
  });
  it('scores near-duplicates', () => {
    expect(similarity('The Odyssey', 'Odyssey')).toBe(1);
    expect(similarity('Amélie', 'Amelie')).toBe(1);
    expect(
      similarity('Project Hail Mary', 'Project Hail Marry'),
    ).toBeGreaterThan(0.8);
    expect(similarity('Hoppers', 'Hexed')).toBeLessThan(0.5);
  });
});
describe('matching without AI', () => {
  const comedy = film('Comedy', ['Comedy', 'Family']);
  const horror = film('Horror', ['Horror'], { director: 'A. Director' });
  const other = film('Other', ['Drama'], { director: 'A. Director' });
  const all = [comedy, horror, other];
  it('ranks by shared genre and director, never the film itself', () => {
    expect(similarTo(horror, all).map((m) => m.movie.title)).toEqual(['Other']);
    expect(similarTo(comedy, all)).toEqual([]);
  });
  it('excludes films already in the library', () => {
    const matches = forLibrary([comedy], [...all, film('New', ['Comedy'])]);
    expect(matches.map((m) => m.movie.title)).toEqual(['New']);
    expect(matches[0]!.reason).toContain('Comedy');
  });
  it('puts films with every chosen mood before partial matches', () => {
    const matches = forMoods(
      ['Funny', 'Dark'],
      [
        film('One', [], { moods: ['Dark'] }),
        film('Both', [], { moods: ['Funny', 'Dark'] }),
        film('None', [], { moods: ['Cozy'] }),
      ],
    );
    expect(matches.map((m) => [m.movie.title, m.reason])).toEqual([
      ['Both', 'Funny · Dark'],
      ['One', 'Dark'],
    ]);
  });
  it('maps moods to genres and falls back to suggestions', () => {
    expect([
      ...moodGenres('something warm', [...all, film('War', ['War'])]),
    ]).not.toContain('War');
    expect(forMood('make me laugh', all)[0]!.movie).toBe(comedy);
    expect([...moodGenres('what am I missing', all)]).toEqual([]);
    const pick = film('Pick', ['War'], { editorialPick: true });
    expect(forMood('zzz', [...all, pick]).map((m) => m.movie)).toEqual([pick]);
  });
});
describe('moods and keywords', () => {
  it('extracts phrases without names or filler words', () => {
    const found = phrases('A shy robot helps Marta across the ruined city.');
    expect(found).toContain('shy robot');
    expect(found).toContain('ruined city');
    expect(found.join(' ')).not.toMatch(/marta|the|across/i);
  });
  it('gives a film several moods and reads moods from a request', async () => {
    const tags = tagger(fakeModels());
    const result = await tags.film({
      genres: ['Comedy', 'Horror'],
      synopsis: 'Grief turns a village upside down.',
    });
    expect(result.moods).toEqual(expect.arrayContaining(['Funny', 'Scary']));
    expect(result.keywords).toContain('grief');
    expect(await tags.request('romantic')).toEqual(['Romantic']);
    expect(await tags.request('zzz')).toEqual([]);
  });
  it('accepts only known moods in a query', () => {
    expect(movieQuerySchema.parse({ moods: 'Funny,Dark' }).moods).toEqual([
      'Funny',
      'Dark',
    ]);
    expect(movieQuerySchema.safeParse({ moods: 'Grumpy' }).success).toBe(false);
  });
});
describe('translation', () => {
  it('fixes labels, splits sentences and remembers results', async () => {
    const models = fakeModels();
    const translate = translator(models);
    const first = await translate(
      [
        'Trailer',
        'DISCOVER',
        'Page 2 of 9',
        'Funny · Dark',
        'Dr. Seuss writes. A cat reads.',
      ],
      'fr',
    );
    expect(first).toEqual({
      ready: true,
      texts: [
        'Bande-annonce',
        'DÉCOUVRIR',
        'Page 2 sur 9',
        'Drôle · Sombre',
        'fr(Dr. Seuss writes.) fr(A cat reads.)',
      ],
    });
    const calls = models.translated.length;
    await translate(['A cat reads.'], 'fr');
    expect(models.translated).toHaveLength(calls);
  });
  it('reports an unavailable model without breaking', async () => {
    await expect(translator()(['Hi'], 'ar')).rejects.toMatchObject({
      status: 503,
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = translator({
      ...fakeModels(),
      translate: () => Promise.reject(new Error('offline')),
    });
    await expect(broken(['Hi'], 'ar')).rejects.toMatchObject({
      code: 'TRANSLATION_UNAVAILABLE',
    });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
describe('news feeds', () => {
  const feed = { publisher: 'Example', url: 'https://www.example.com/rss' };
  const item = (title: string, link: string, date: string) =>
    `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item>`;
  const day = 'Fri, 18 Dec 2026 10:00:00 GMT';
  it('keeps dated items on the publisher’s own site only', () => {
    const xml = [
      item('<![CDATA[A &amp; B&#8217;s film]]>', 'https://example.com/a', day),
      item('No date', 'https://example.com/b', 'soon'),
      item('Elsewhere', 'https://evil.example/c', day),
      item('Script', 'javascript:alert(1)', day),
    ].join('');
    expect(readFeed(xml, feed)).toEqual([
      {
        title: 'A & B’s film',
        url: 'https://example.com/a',
        publisher: 'Example',
        publishedAt: '2026-12-18T10:00:00.000Z',
      },
    ]);
  });
  it('survives single failures, reports total failure, and caches', async () => {
    const now = new Date().toUTCString();
    const fetcher = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('variety')
        ? new Response(item('Story', 'https://variety.com/x', now))
        : new Response('', { status: 500 }),
    );
    const sources = aiSources(fetcher);
    expect(await sources.headlines()).toHaveLength(1);
    const calls = fetcher.mock.calls.length;
    await sources.headlines();
    expect(fetcher.mock.calls).toHaveLength(calls);
    const down = aiSources(async () => new Response('', { status: 500 }));
    await expect(down.headlines()).rejects.toThrow('No news source');
  });
});
describe('film lookup', () => {
  it('does not guess between films that share a title', async () => {
    const claim = (value: object) => [
      { rank: 'normal', mainsnak: { datavalue: { value } } },
    ];
    const film = (year: number) => ({
      claims: {
        P57: claim({ id: 'Q9' }),
        P577: claim({ time: `+${year}-01-01T00:00:00Z` }),
      },
    });
    const sources = aiSources(async (input) => {
      const url = new URL(String(input));
      if (url.hostname === 'en.wikipedia.org')
        return Response.json({
          query: {
            pages: [2016, 2026].map((year) => ({
              title: `The Odyssey (${year} film)`,
              extract: 'A film.',
              fullurl: `https://en.wikipedia.org/wiki/${year}`,
              pageprops: { wikibase_item: `Q${year}` },
            })),
          },
        });
      return Response.json({
        entities: { Q2016: film(2016), Q2026: film(2026) },
      });
    });
    expect(await sources.film('The Odyssey', null)).toBeNull();
    expect(await sources.film('The Odyssey', 2026)).toMatchObject({
      title: 'The Odyssey (2026 film)',
      year: 2026,
      director: null,
    });
    expect(await sources.film('The Odyssey', 1999)).toBeNull();
  });
});
describe('Claude provider', () => {
  const output = z.object({ summary: z.string() });
  const reply = (text: string, stop_reason = 'end_turn') => ({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text }],
    stop_reason,
    usage: { input_tokens: 1, output_tokens: 1 },
  });
  const setup = (limit = 5) => {
    const fetcher = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        Response.json(reply('{"summary":"Fine"}')),
    );
    const provider = claudeProvider(
      {
        AI_MODEL: 'claude-opus-5-5',
        AI_TIMEOUT_MS: 2000,
        AI_DAILY_LIMIT: limit,
      },
      { apiKey: 'test-only', fetch: fetcher },
    );
    const create = () =>
      provider.create({
        system: 'System',
        messages: [{ role: 'user', content: 'Hello' }],
        output,
        maxTokens: 100,
        signal: AbortSignal.timeout(2000),
      });
    return { fetcher, create };
  };
  it('sends a token limit and an output schema, and reads the answer', async () => {
    const { fetcher, create } = setup();
    expect(readOutput(await create(), output)).toEqual({ summary: 'Fine' });
    const body = JSON.parse(String(fetcher.mock.calls[0]![1]!.body));
    expect(body).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: 100,
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema' } },
    });
  });
  it('stops at the daily limit without calling the model', async () => {
    const { fetcher, create } = setup(1);
    await create();
    await expect(create()).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('rejects refusals, truncated answers and malformed output', () => {
    const read = (...args: Parameters<typeof reply>) =>
      readOutput(reply(...args) as never, output);
    expect(() => read('', 'refusal')).toThrow('refusal');
    expect(() => read('{"summary":"Cut', 'max_tokens')).toThrow('max_tokens');
    expect(() => read('not json')).toThrow();
    expect(() => read('{"other":1}')).toThrow();
  });
  it('is off unless enabled explicitly', () => {
    const DATABASE_URL = 'postgresql://localhost/frame_test';
    expect(readConfig({ DATABASE_URL }).AI_ENABLED).toBe('false');
    expect(
      readConfig({ DATABASE_URL, ANTHROPIC_API_KEY: 'x' }),
    ).not.toHaveProperty('ANTHROPIC_API_KEY');
  });
});
