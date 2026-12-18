import { useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, Check } from 'lucide-react';
import { watchlistQuerySchema } from '@frame/contracts';
import { api } from '../lib/api';
import { useScope } from '../lib/session';
import {
  PageHeading,
  Loading,
  ErrorState,
  EmptyState,
  Pagination,
} from '../components/common';
import { MovieCard } from '../components/movie-card';
import { LibraryActions } from '../components/library-actions';
import { LibrarySuggestions } from '../components/ai';
import { Button } from '../components/ui/button';
export function Library() {
  const [params, setParams] = useSearchParams();
  const scope = useScope();
  const parsed = watchlistQuerySchema.safeParse(Object.fromEntries(params));
  const q = parsed.success ? parsed.data : watchlistQuerySchema.parse({});
  const query = new URLSearchParams({
    ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])),
    pageSize: '12',
  }).toString();
  const result = useQuery({
    queryKey: ['library', scope, query],
    queryFn: ({ signal }) => api.library(query, signal),
  });
  return (
    <>
      <PageHeading
        eyebrow="YOUR COLLECTION"
        title="My Library"
        description="The films you’re saving for a quiet evening. The stories you’ve already made time for."
      />
      <nav aria-label="Library filters" className="mb-8 flex flex-wrap gap-2">
        {[
          { value: '', label: 'All films', icon: Bookmark },
          { value: 'WATCHLIST', label: 'Watchlist', icon: Bookmark },
          { value: 'WATCHED', label: 'Watched', icon: Check },
        ].map(({ value, label, icon: Icon }) => (
          <Button
            key={value}
            variant={(q.status ?? '') === value ? 'default' : 'outline'}
            aria-pressed={(q.status ?? '') === value}
            onClick={() => setParams(value ? { status: value } : {})}
          >
            <Icon />
            {label}
          </Button>
        ))}
      </nav>
      <p className="mb-6 text-xs text-muted-foreground">
        Only movies currently eligible for your account are shown.
      </p>
      {result.isPending ? (
        <Loading label="Opening your library…" />
      ) : result.error ? (
        <ErrorState error={result.error} retry={() => void result.refetch()} />
      ) : result.data?.data.length ? (
        <>
          <div className="movie-grid">
            {result.data.data.map((entry) => (
              <div key={entry.movie.id}>
                <MovieCard movie={entry.movie} />
                <div className="mt-4 border-t border-border pt-3">
                  <LibraryActions
                    movieId={entry.movie.id}
                    knownStatus={entry.status}
                  />
                </div>
              </div>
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
          <div className="mt-12">
            <LibrarySuggestions />
          </div>
        </>
      ) : (
        <EmptyState
          title={
            q.page > 1
              ? 'No films on this page'
              : q.status === 'WATCHED'
                ? 'Your watched collection starts here'
                : 'Make room for a great story'
          }
          action={
            <Button asChild>
              <Link to="/">Discover movies</Link>
            </Button>
          }
        >
          Open a movie to save it to your watchlist or mark it as watched.
          {q.page > 1 && (
            <Button
              variant="ghost"
              onClick={() => setParams(q.status ? { status: q.status } : {})}
            >
              Go to first page
            </Button>
          )}
        </EmptyState>
      )}
    </>
  );
}
