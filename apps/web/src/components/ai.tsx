import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ExternalLink, Sparkles } from 'lucide-react';
import type {
  Movie,
  NewsItem,
  RecommendationInput,
  Recommendations,
} from '@frame/contracts';
import { api } from '../lib/api';
import { useScope } from '../lib/session';
import { useSettings } from '../lib/settings';
import { Button } from './ui/button';
import { MovieRow } from './movie-row';
export function useAiStatus() {
  return useQuery({
    queryKey: ['ai-status'],
    queryFn: ({ signal }) => api.aiStatus(signal),
    staleTime: 300_000,
  });
}
export function AiPanel({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="rounded-xl border border-border bg-card p-5 sm:p-6"
    >
      <h2 className="flex items-center gap-3 font-medium">
        <Sparkles size={18} className="text-primary" aria-hidden="true" />
        {title}
      </h2>
      {description && (
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          {description}
        </p>
      )}
      {children}
    </section>
  );
}
export function AiError({ error }: { error: Error }) {
  return (
    <p role="alert" className="mt-4 text-sm text-warning">
      {error.message}
    </p>
  );
}
export function NewsLinks({
  items,
  films = false,
}: {
  items: NewsItem[];
  // Also link to the film each headline is about.
  films?: boolean;
}) {
  const { language } = useSettings();
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium' });
  return (
    <ul className="mt-4 divide-y divide-border">
      {items.map((item) => (
        <li key={item.url} className="py-3">
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-start gap-2 text-sm leading-6 hover:text-primary"
          >
            {item.title}
            <ExternalLink
              size={14}
              className="mt-1.5 shrink-0"
              aria-label="Opens in a new tab"
            />
          </a>
          <p className="mt-1 text-xs text-muted-foreground">
            <span translate="no">
              {`${item.publisher} · `}
              <time dateTime={item.publishedAt}>
                {date.format(new Date(item.publishedAt))}
              </time>
            </span>
            {films && (
              <>
                {' · '}
                <Link
                  to={`/movies/${item.movie.id}`}
                  translate="no"
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {item.movie.title}
                </Link>
              </>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
export function useNews(movieId?: string) {
  const scope = useScope();
  return useQuery({
    queryKey: ['news', scope, movieId],
    queryFn: ({ signal }) => api.news(movieId, signal),
    staleTime: 900_000,
    retry: false,
  });
}
export function MovieNews({ movie }: { movie: Movie }) {
  const [shown, setShown] = useState(false);
  const items = useNews(movie.id).data?.data;
  // A film's page doesn't need an empty news box.
  if (!items?.length) return null;
  return (
    <section aria-label="In the news" className="mt-12">
      <h2 className="text-2xl font-semibold tracking-tight">In the news</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Headlines from the last 30 days that mention this film.
      </p>
      {shown ? (
        <NewsLinks items={items} />
      ) : (
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => setShown(true)}
        >
          {`Show headlines (${items.length}) – may contain spoilers`}
        </Button>
      )}
    </section>
  );
}
export const sourceNote = ({ source }: Recommendations) =>
  source === 'ai'
    ? 'Chosen by AI from films available to you.'
    : 'Matched from your catalog, without paid AI.';
function Picks({ result }: { result: Recommendations }) {
  if (!result.data.length)
    return (
      <p className="mt-4 text-sm text-muted-foreground">
        Nothing to suggest yet. Save a few films to your library first.
      </p>
    );
  return (
    <>
      <p className="mb-4 mt-5 text-xs text-muted-foreground">
        {sourceNote(result)}
      </p>
      <MovieRow
        label="suggested films"
        items={result.data.map(({ movie, reason }) => ({
          movie,
          note: reason,
        }))}
      />
    </>
  );
}
function useRecommendations() {
  return useMutation({
    mutationFn: (input: RecommendationInput) => api.recommend(input),
  });
}
export function LibrarySuggestions() {
  const picks = useRecommendations();
  return (
    <AiPanel
      title="Your next favorite"
      description="Suggestions based on the films in your library. Only their titles and genres are used, never your account details."
    >
      <Button
        className="mt-5"
        variant="outline"
        disabled={picks.isPending}
        onClick={() => picks.mutate({ basis: 'library' })}
      >
        {picks.isPending
          ? 'Choosing…'
          : picks.data
            ? 'Suggest again'
            : 'Suggest films'}
      </Button>
      <div aria-live="polite">
        {picks.error && <AiError error={picks.error} />}
        {picks.data && <Picks result={picks.data} />}
      </div>
    </AiPanel>
  );
}
export function MovieSummary({ movieId }: { movieId: string }) {
  const status = useAiStatus();
  const summary = useMutation({
    mutationFn: (spoilers: boolean) => api.summary(movieId, spoilers),
  });
  if (!status.data) return null;
  if (!status.data.enabled)
    return (
      <AiPanel
        title="Summary"
        description="AI summaries are turned off. The description above comes from the catalog."
      />
    );
  const data = summary.data;
  return (
    <AiPanel
      title="Summary"
      description="Written by AI from the catalog and the film’s Wikipedia article. The spoiler-free version is written without seeing the plot."
    >
      <div className="mt-5 flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={summary.isPending}
          onClick={() => summary.mutate(false)}
        >
          Summarize without spoilers
        </Button>
        <Button
          variant="ghost"
          disabled={summary.isPending}
          onClick={() => summary.mutate(true)}
        >
          Full plot, with spoilers
        </Button>
      </div>
      <div aria-live="polite">
        {summary.isPending && (
          <p className="mt-4 text-sm text-muted-foreground">
            Writing a summary…
          </p>
        )}
        {summary.error && <AiError error={summary.error} />}
        {data && !summary.isPending && (
          <div className="mt-5">
            <p className="text-xs font-semibold text-muted-foreground">
              {data.source === 'catalog'
                ? 'AI couldn’t write this one, so here is the catalog description'
                : data.spoilers
                  ? 'Contains spoilers · AI-generated'
                  : 'Spoiler-free · AI-generated'}
            </p>
            <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-7">
              {data.summary}
            </p>
            {data.references.map((reference) => (
              <a
                key={reference.url}
                href={reference.url}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-block text-xs text-primary underline underline-offset-4"
              >
                {`Source: ${reference.title}`}
              </a>
            ))}
          </div>
        )}
      </div>
    </AiPanel>
  );
}
export function SimilarMovies({ movieId }: { movieId: string }) {
  const scope = useScope();
  const result = useQuery({
    queryKey: ['similar', scope, movieId],
    queryFn: ({ signal }) => api.similar(movieId, signal),
  });
  if (!result.data?.data.length) return null;
  return (
    <section aria-label="More like this" className="mt-12">
      <h2 className="mb-5 text-2xl font-semibold tracking-tight">
        More like this
      </h2>
      <MovieRow
        label="similar films"
        items={result.data.data.map(({ movie, reason }) => ({
          movie,
          note: reason,
        }))}
      />
    </section>
  );
}
