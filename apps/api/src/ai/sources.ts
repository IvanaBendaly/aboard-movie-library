// Public sources used to ground AI features. Only film titles and public
// Wikidata IDs are ever sent; no key or account is needed.
import { normalizeTitle } from './text.js';
export interface Article {
  title: string;
  url: string;
  intro: string;
  plot: string | null;
}
export interface FilmFacts extends Article {
  year: number | null;
  director: string | null;
  runtimeMinutes: number | null;
  genres: string[];
}
export interface Headline {
  title: string;
  url: string;
  publisher: string;
  publishedAt: string;
}
const feeds = [
  { publisher: 'The Guardian', url: 'https://www.theguardian.com/film/rss' },
  { publisher: 'Variety', url: 'https://variety.com/v/film/feed/' },
  { publisher: 'Deadline', url: 'https://deadline.com/v/film/feed/' },
  { publisher: '/Film', url: 'https://www.slashfilm.com/feed/' },
  {
    publisher: 'The Hollywood Reporter',
    url: 'https://www.hollywoodreporter.com/c/movies/feed/',
  },
];
const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
const plain = (xml: string) =>
  xml
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x?[\da-f]+|\w+);/gi, (whole, code: string) => {
      if (!code.startsWith('#')) return entities[code.toLowerCase()] ?? whole;
      const point = /^#x/i.test(code)
        ? parseInt(code.slice(2), 16)
        : parseInt(code.slice(1), 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
// Items without a title, a real date or a link on the publisher's own site are
// dropped rather than repaired.
export function readFeed(xml: string, feed: (typeof feeds)[number]) {
  const site = new URL(feed.url).hostname.replace(/^www\./, '');
  return (xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? []).flatMap((item) => {
    const field = (name: string) =>
      plain(
        item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ??
          '',
      );
    const title = field('title');
    const date = new Date(field('pubDate'));
    const url = URL.parse(field('link'));
    if (
      !title ||
      Number.isNaN(date.getTime()) ||
      url?.protocol !== 'https:' ||
      url.hostname.replace(/^www\./, '') !== site
    )
      return [];
    return [
      {
        title,
        url: url.href,
        publisher: feed.publisher,
        publishedAt: date.toISOString(),
      },
    ];
  });
}
function cache<T>(ttlMs: number, load: (key: string) => Promise<T>) {
  const entries = new Map<string, { at: number; value: Promise<T> }>();
  return (key: string) => {
    const hit = entries.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return hit.value;
    const value = load(key);
    entries.delete(key);
    entries.set(key, { at: Date.now(), value });
    if (entries.size > 500) entries.delete(entries.keys().next().value!);
    value.catch(() => entries.delete(key));
    return value;
  };
}
type Claim = { mainsnak: { datavalue?: { value: unknown } }; rank: string };
type Entity = {
  claims?: Record<string, Claim[]>;
  labels?: Record<string, { value: string }>;
  sitelinks?: { enwiki?: { title: string } };
};
type Page = {
  title: string;
  extract?: string;
  fullurl?: string;
  pageprops?: { wikibase_item?: string };
};
export function aiSources(fetcher: typeof fetch = fetch) {
  async function get(url: string) {
    const response = await fetcher(url, {
      headers: { 'User-Agent': 'FRAME-movie-library/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Source returned ${response.status}`);
    return response;
  }
  const query = async (host: string, params: Record<string, string>) =>
    (
      await get(
        `https://${host}/w/api.php?${new URLSearchParams({ ...params, format: 'json', formatversion: '2' })}`,
      )
    ).json();
  const wikidata = async (ids: string[], props: string) =>
    (
      (await query('www.wikidata.org', {
        action: 'wbgetentities',
        ids: ids.join('|'),
        props,
        languages: 'en|mul',
        sitefilter: 'enwiki',
      })) as { entities?: Record<string, Entity> }
    ).entities ?? {};
  const pages = async (params: Record<string, string>) =>
    (
      (await query('en.wikipedia.org', {
        action: 'query',
        prop: 'extracts|info|pageprops',
        explaintext: '1',
        inprop: 'url',
        ppprop: 'wikibase_item',
        ...params,
      })) as { query?: { pages?: Page[] } }
    ).query?.pages ?? [];
  const toArticle = (page?: Page): Article | null =>
    page?.extract && page.fullurl
      ? {
          title: page.title,
          url: page.fullurl,
          intro: page.extract.split(/\n== /)[0]!.trim().slice(0, 3000),
          plot:
            page.extract
              .match(
                /\n== ?(?:Plot|Synopsis|Premise|Story)(?: summary)? ?==\n([\s\S]*?)(?=\n== ?[^=]|$)/,
              )?.[1]
              ?.trim()
              .slice(0, 12000) || null,
        }
      : null;
  const headlines = cache(15 * 60_000, async () => {
    const results = await Promise.allSettled(
      feeds.map(async (feed) =>
        readFeed(await (await get(feed.url)).text(), feed),
      ),
    );
    if (results.every((r) => r.status === 'rejected'))
      throw new Error('No news source could be reached');
    const oldest = Date.now() - 30 * 86_400_000;
    const items = results
      .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
      .filter((item) => Date.parse(item.publishedAt) > oldest);
    return [...new Map(items.map((item) => [item.url, item])).values()].sort(
      (a, b) => b.publishedAt.localeCompare(a.publishedAt),
    );
  });
  return {
    headlines: (): Promise<Headline[]> => headlines('all'),
    // The English Wikipedia article for a film, found by its exact Wikidata ID.
    article: cache(24 * 3600_000, async (id: string) => {
      const title = (await wikidata([id], 'sitelinks'))[id]?.sitelinks?.enwiki
        ?.title;
      return title
        ? toArticle((await pages({ titles: title, redirects: '1' }))[0])
        : null;
    }),
    // Facts for a film by title. Only an exact title match is accepted. The year
    // must match when given, and is needed when several films share the title.
    async film(title: string, year: number | null): Promise<FilmFacts | null> {
      const found = (
        await pages({
          generator: 'search',
          gsrsearch: `${title} ${year ?? ''} film`,
          gsrlimit: '8',
          exintro: '1',
          exlimit: 'max',
        })
      ).filter(
        (page) =>
          page.pageprops?.wikibase_item &&
          normalizeTitle(page.title.replace(/ \([^)]*film\)$/, '')) ===
            normalizeTitle(title),
      );
      if (!found.length) return null;
      const records = await wikidata(
        found.map((page) => page.pageprops!.wikibase_item!),
        'claims',
      );
      const films = found.flatMap((page) => {
        const claims = records[page.pageprops!.wikibase_item!]?.claims ?? {};
        const values = (property: string) => {
          const all = claims[property] ?? [];
          const preferred = all.filter((c) => c.rank === 'preferred');
          return (preferred.length ? preferred : all).flatMap((c) =>
            c.rank !== 'deprecated' && c.mainsnak.datavalue
              ? [c.mainsnak.datavalue.value]
              : [],
          );
        };
        const years = values('P577')
          .map((v) => Number((v as { time: string }).time.slice(1, 5)))
          .filter(Boolean);
        const directors = values('P57').map((v) => (v as { id: string }).id);
        const genres = values('P136').map((v) => (v as { id: string }).id);
        // Books and games share titles with films; only films list a director.
        if (
          !directors.length ||
          (year && years.length && !years.includes(year))
        )
          return [];
        const article = toArticle(page);
        return article ? [{ article, values, years, directors, genres }] : [];
      });
      const film = films[0];
      if (!film || (!year && films.length > 1)) return null;
      const { article, values, years, directors, genres } = film;
      const names = await wikidata(
        [...directors, ...genres].slice(0, 20),
        'labels',
      );
      const label = (id: string) =>
        names[id]?.labels?.en?.value ?? names[id]?.labels?.mul?.value;
      const runtime = values('P2047').find((v) =>
        (v as { unit: string }).unit.endsWith('/Q7727'),
      ) as { amount: string } | undefined;
      const minutes = runtime ? Math.round(Number(runtime.amount)) : 0;
      return {
        ...article,
        year: year ?? (years.length ? Math.min(...years) : null),
        director:
          directors
            .map(label)
            .filter((name) => name !== undefined)
            .join(', ')
            .slice(0, 200) || null,
        runtimeMinutes: minutes > 0 && minutes <= 1500 ? minutes : null,
        genres: genres.map(label).filter((name) => name !== undefined),
      };
    },
  };
}
