import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, Calendar, Clapperboard, Pencil, Play } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useScope, useSession } from '../lib/session';
import {
  Poster,
  AgeBadge,
  Backdrop,
  PickBadge,
} from '../components/movie-card';
import {
  BackLink,
  EmptyState,
  ErrorState,
  Loading,
} from '../components/common';
import { LibraryActions } from '../components/library-actions';
import { MovieVideo } from '../components/movie-video';
import { MovieNews, MovieSummary, SimilarMovies } from '../components/ai';
import { Button } from '../components/ui/button';
import { trailerFrames } from '../lib/video';
export function MovieDetails() {
  const { id = '' } = useParams();
  const scope = useScope();
  const { user } = useSession();
  const result = useQuery({
    queryKey: ['movie', scope, id],
    queryFn: ({ signal }) => api.movie(id, signal),
  });
  if (result.isPending) return <Loading label="Loading film details…" />;
  if (result.error)
    return (
      <>
        <BackLink />
        {result.error instanceof ApiError && result.error.status === 404 ? (
          <EmptyState title="This movie isn’t available">
            It may have been removed or may not be eligible for your account.
            Restricted movie details are never displayed.
          </EmptyState>
        ) : (
          <ErrorState
            error={result.error}
            retry={() => void result.refetch()}
          />
        )}
      </>
    );
  const movie = result.data;
  // The catalog uses the film's cover, so this page shows other moments.
  const [scene, portrait] = trailerFrames(movie.trailerUrl);
  return (
    <>
      <BackLink />
      <div
        className={`relative grid gap-8 rounded-2xl md:grid-cols-[minmax(180px,290px)_1fr] md:gap-12 ${movie.backdropUrl ? 'on-dark bg-background p-5 sm:p-8' : ''}`}
      >
        <Backdrop key={movie.id} movie={movie} scene={scene} />
        <Poster
          key={`${movie.id} poster`}
          movie={movie}
          portrait={portrait}
          className="mx-auto w-full max-w-[290px]"
        />
        <section className="relative self-center">
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <AgeBadge age={movie.minimumAge} />
            {movie.editorialPick && <PickBadge />}
            {movie.genres.map((g) => (
              <Link
                key={g}
                to={`/explore?genre=${encodeURIComponent(g)}`}
                className="rounded-full bg-accent px-3 py-1 text-xs text-muted-foreground hover:text-primary"
              >
                {g}
              </Link>
            ))}
          </div>
          <h1
            translate="no"
            className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl"
          >
            {movie.title}
          </h1>
          <dl className="my-6 flex flex-wrap gap-x-6 gap-y-3 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <Calendar size={16} />
              <dt className="sr-only">Release year</dt>
              <dd>{movie.year}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Clock size={16} />
              <dt className="sr-only">Runtime</dt>
              <dd>
                {movie.runtimeMinutes
                  ? `${movie.runtimeMinutes} min`
                  : 'Runtime not listed'}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <Clapperboard size={16} />
              <dt className="sr-only">Director</dt>
              <dd translate={movie.director ? 'no' : undefined}>
                {movie.director ?? 'Director not listed'}
              </dd>
            </div>
          </dl>
          <p className="max-w-2xl whitespace-pre-line text-sm leading-7 text-muted-foreground">
            {movie.synopsis ||
              'A description hasn’t been added for this film yet.'}
          </p>
          {movie.moods.length > 0 && (
            <ul aria-label="Moods" className="mt-5 flex flex-wrap gap-2">
              {movie.moods.map((mood) => (
                <li key={mood}>
                  <Link
                    to={`/explore?moods=${encodeURIComponent(mood)}`}
                    className="tag hover:text-primary"
                  >
                    {mood}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {movie.minimumAge === null && (
            <p className="mt-5 rounded-lg border border-amber-400/25 bg-amber-400/5 p-4 text-sm text-warning">
              Awaiting age review. This title is visible only to administrators.
            </p>
          )}
          {(movie.watchUrl || movie.trailerUrl) && (
            <div className="mt-8 flex flex-wrap gap-2">
              {movie.watchUrl && (
                <Button asChild>
                  <a href="#watch">
                    <Play />
                    Watch the film
                  </a>
                </Button>
              )}
              {movie.trailerUrl && (
                <Button asChild variant="outline">
                  <a href="#trailer">
                    <Play />
                    Trailer
                  </a>
                </Button>
              )}
            </div>
          )}
          <div className="mt-4">
            <LibraryActions movieId={id} />
          </div>
          {user?.role === 'ADMIN' && (
            <Button asChild variant="ghost" className="mt-4">
              <Link to={`/admin/movies/${id}/edit`}>
                <Pencil />
                Edit movie
              </Link>
            </Button>
          )}
        </section>
      </div>
      {(movie.artworkCredit || movie.artworkSource) && (
        <p className="mt-4 text-xs leading-5 text-muted-foreground">
          <span>Artwork:</span>{' '}
          <span translate="no">{movie.artworkCredit || 'see source'}</span>
          {movie.artworkSource && (
            <>
              {' · '}
              <a
                href={movie.artworkSource}
                target="_blank"
                rel="noreferrer"
                className="text-primary underline underline-offset-4"
              >
                Artwork source
              </a>
            </>
          )}
        </p>
      )}
      {(movie.watchUrl || movie.trailerUrl) && (
        <div
          className={`mt-12 grid gap-8 ${movie.watchUrl && movie.trailerUrl ? 'lg:grid-cols-2' : 'max-w-4xl'}`}
        >
          {movie.watchUrl && (
            <MovieVideo
              id="watch"
              title="Watch the film"
              label={`${movie.title}, full film`}
              url={movie.watchUrl}
              poster={movie.backdropUrl}
            />
          )}
          {movie.trailerUrl && (
            <MovieVideo
              key={movie.trailerUrl}
              id="trailer"
              title="Trailer"
              label={`${movie.title} trailer`}
              url={movie.trailerUrl}
              poster={movie.backdropUrl}
            />
          )}
        </div>
      )}
      <div className="mt-12">
        <MovieSummary key={id} movieId={id} />
      </div>
      <SimilarMovies movieId={id} />
      <MovieNews key={movie.id} movie={movie} />
    </>
  );
}
