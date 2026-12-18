import { useEffect } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router-dom';
import {
  MessageCircle,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { movieQuerySchema } from '@frame/contracts';
import { api } from '../lib/api';
import { useScope, useSession } from '../lib/session';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { MovieCard } from '../components/movie-card';
import { MoodChips, toggleMood } from '../components/moods';
import { askAssistant } from '../components/chatbot';
import {
  EmptyState,
  ErrorState,
  Loading,
  Pagination,
  PageHeading,
} from '../components/common';
const genres = [
  'Action',
  'Adventure',
  'Animated',
  'Biography',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Family',
  'Fantasy',
  'Historical',
  'Horror',
  'Musical',
  'Mystery',
  'Romance',
  'Science Fiction',
  'Sports',
  'Thriller',
  'War',
];
// "Smart" searches by meaning, like the assistant, unless an order is chosen.
// Without it a search matches titles and directors only.
export function useCatalog({ smart = false } = {}) {
  const [params, setParams] = useSearchParams();
  const defaults = {
    pageSize: 12,
    ...(smart && params.get('search') ? { sort: 'relevance' } : {}),
  };
  const parsed = movieQuerySchema.safeParse({
    ...defaults,
    ...Object.fromEntries(params),
  });
  const query = parsed.success ? parsed.data : movieQuerySchema.parse(defaults);
  const normalized = new URLSearchParams(
    Object.entries(query).map(([key, value]) => [key, String(value)]),
  ).toString();
  const scope = useScope();
  const result = useQuery({
    queryKey: ['movies', scope, normalized],
    queryFn: ({ signal }) => api.movies(normalized, signal),
    placeholderData: keepPreviousData,
  });
  return { params, setParams, query, result, invalid: !parsed.success };
}
export function CatalogFilters({
  params,
  onChange,
  smart = false,
}: {
  params: URLSearchParams;
  onChange: (p: URLSearchParams) => void;
  smart?: boolean;
}) {
  const genre = params.get('genre') ?? '';
  const moods = params.get('moods');
  return (
    <form
      key={params.toString()}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const next = new URLSearchParams();
        for (const [key, value] of data)
          if (String(value).trim()) next.set(key, String(value).trim());
        next.set('pageSize', '12');
        onChange(next);
      }}
      className="mb-8 rounded-xl border border-border bg-card p-4"
    >
      {moods && <input type="hidden" name="moods" value={moods} />}
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="absolute start-3.5 top-3.5 size-4 text-muted-foreground" />
          <Input
            name="search"
            type="search"
            aria-label="Search movies"
            placeholder={
              smart
                ? 'A title, a keyword or a whole sentence'
                : 'Search title or director'
            }
            defaultValue={params.get('search') ?? ''}
            maxLength={200}
            className="ps-10"
          />
        </div>
        <Button type="submit" className="h-11">
          <SlidersHorizontal />
          Search
        </Button>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="field-label">
          <span>Genre</span>
          <select name="genre" defaultValue={genre} className="select">
            <option value="">Any genre</option>
            {genre && !genres.includes(genre) && (
              <option value={genre}>{genre}</option>
            )}
            {genres.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          <span>Year</span>
          <Input
            name="year"
            type="number"
            placeholder="Any year"
            min={1888}
            max={2100}
            defaultValue={params.get('year') ?? ''}
          />
        </label>
        <label className="field-label">
          <span>Sort by</span>
          <select
            name="sort"
            defaultValue={params.get('sort') ?? (smart ? '' : 'title')}
            className="select"
          >
            {smart && <option value="">Best match (AI semantic search)</option>}
            <option value="title">Title</option>
            <option value="year">Release year</option>
            <option value="createdAt">Date added</option>
          </select>
        </label>
        <label className="field-label">
          <span>Order</span>
          <select
            name="order"
            defaultValue={params.get('order') ?? 'asc'}
            className="select"
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </label>
      </div>
      <label className="mt-4 inline-flex items-center gap-2 text-sm text-muted-foreground">
        <input
          type="checkbox"
          name="collection"
          value="editors-picks"
          defaultChecked={params.get('collection') === 'editors-picks'}
          className="size-4 accent-primary"
        />
        <span>Suggestions only</span>
      </label>
    </form>
  );
}
export function Explore() {
  const { params, setParams, query, result, invalid } = useCatalog({
    smart: true,
  });
  const { user } = useSession();
  const search = params.toString();
  useEffect(() => {
    if (search) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [search]);
  const moods = query.moods ?? [];
  const total = result.data?.pagination.total ?? 0;
  return (
    <section aria-label="Full collection">
      <PageHeading
        eyebrow="BROWSE THE CATALOG"
        title="Explore the full collection"
        description="Type a title, a keyword, or a sentence such as “a wedding that goes wrong”. You can write in your own language."
      />
      <CatalogFilters params={params} onChange={setParams} smart />
      <div className="mb-8">
        <MoodChips
          selected={moods}
          onToggle={(mood) => {
            const next = new URLSearchParams(params);
            next.delete('page');
            const chosen = toggleMood(moods, mood);
            if (chosen.length) next.set('moods', chosen.join(','));
            else next.delete('moods');
            setParams(next);
          }}
        />
      </div>
      {invalid && (
        <p role="status" className="mb-4 text-sm text-warning">
          Some URL filters were invalid. Showing the default collection.
        </p>
      )}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>
            {user?.role === 'ADMIN'
              ? 'Reviewer view, includes unclassified titles.'
              : user
                ? 'Showing movies eligible for your date of birth'
                : 'Showing all-ages movies only.'}
          </span>
          {!user && (
            <Link className="text-primary underline" to="/login">
              Sign in to see every movie for your age
            </Link>
          )}
        </div>
        {params.size > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setParams({})}>
            Clear filters
          </Button>
        )}
      </div>
      {query.search && !result.isPending && !result.error && (
        <div className="mb-6 flex flex-wrap items-center gap-2 text-sm">
          {!!result.data?.understood?.length && (
            <>
              <span className="text-muted-foreground">Looking for</span>
              {result.data.understood.map((word) => (
                <span key={word} className="tag">
                  {word}
                </span>
              ))}
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => askAssistant(query.search!)}
          >
            <MessageCircle />
            Ask the film assistant
          </Button>
        </div>
      )}
      {result.isPending ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={() => void result.refetch()} />
      ) : result.data.data.length ? (
        <div aria-busy={result.isPlaceholderData}>
          <div className="movie-grid">
            {result.data.data.map((movie) => (
              <MovieCard key={movie.id} movie={movie} />
            ))}
          </div>
          <Pagination
            {...result.data.pagination}
            onPage={(page) => {
              const p = new URLSearchParams(params);
              p.set('page', String(page));
              setParams(p);
            }}
          />
        </div>
      ) : (
        <EmptyState
          title={total ? 'No movies on this page' : 'No movies to show yet'}
          action={
            <Button variant="outline" onClick={() => setParams({})}>
              Reset filters
            </Button>
          }
        >
          <p>
            Try other words or fewer filters. Only reviewed movies eligible for
            your age appear here.
          </p>
          {user?.role === 'ADMIN' && (
            <Link className="text-primary underline" to="/admin">
              New seed titles need classification. Review the catalog.
            </Link>
          )}
        </EmptyState>
      )}
    </section>
  );
}
