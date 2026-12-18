import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { Link } from 'react-router-dom';
import { Film, ArrowUpRight, Play, Star } from 'lucide-react';
import type { Movie } from '@frame/contracts';
import { smallPicture } from '../lib/video';
import { MoviePreview, SoundControl, useHoverPreview } from './movie-preview';
// Picks the first picture that works.
function usePicture(...sources: (string | null | undefined)[]) {
  const [failed, setFailed] = useState<string[]>([]);
  const src =
    sources.find((source) => source && !failed.includes(source)) ?? undefined;
  const fail = () => {
    if (src) setFailed([...failed, src]);
  };
  return {
    src,
    image: {
      src,
      referrerPolicy: 'no-referrer' as const,
      onError: fail,
      onLoad: (event: SyntheticEvent<HTMLImageElement>) => {
        // YouTube answers for a missing picture with a tiny gray one.
        if (event.currentTarget.naturalWidth === 120) fail();
      },
    },
  };
}
export function Poster({
  movie,
  portrait,
  className = '',
}: {
  movie: Movie;
  // Shown instead of the usual cover, without the title over it.
  portrait?: string;
  className?: string;
}) {
  const { src, image } = usePicture(
    portrait,
    movie.posterUrl,
    movie.backdropUrl,
  );
  return (
    <div
      className={`poster relative aspect-[2/3] overflow-hidden rounded-xl ${className}`}
      data-tone={movie.title.length % 4}
    >
      {src && src === portrait ? (
        <img
          {...image}
          alt={`A scene from ${movie.title}`}
          className="poster-frame"
        />
      ) : src && src === movie.posterUrl ? (
        <img
          {...image}
          alt={`${movie.title} poster`}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transform-none"
        />
      ) : (
        <div
          className={`absolute inset-0 flex flex-col justify-between p-5 ${src ? 'poster-shade' : ''}`}
        >
          {src && (
            <img {...image} alt="" loading="lazy" className="poster-still" />
          )}
          {src ? (
            <span />
          ) : (
            <div className="flex items-center justify-between text-[.625rem] tracking-[.22em] text-white/60">
              <span translate="no">FRAME / {movie.year}</span>
              <Film size={18} />
            </div>
          )}
          <div className="poster-caption">
            <span className="mb-4 block h-px w-10 bg-white/40" />
            <p
              translate="no"
              className="poster-title text-2xl font-semibold leading-tight tracking-tight sm:text-3xl"
            >
              {movie.title}
            </p>
            {!src && (
              <p className="mt-4 text-[.625rem] uppercase tracking-[.18em] text-white/55">
                Artwork unavailable
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
// Decorative: missing or broken backdrops leave the plain surface behind them.
export function Backdrop({
  movie,
  scene,
  children,
}: {
  movie: Movie;
  // A moment from the trailer, shown instead of the usual picture.
  scene?: string;
  children?: ReactNode;
}) {
  const { src, image } = usePicture(scene, movie.backdropUrl);
  if (!src) return null;
  return (
    <div className="backdrop" aria-hidden="true">
      <img {...image} alt="" data-scene={src === scene || undefined} />
      {children}
    </div>
  );
}
// A small cover for lists, next to a title that is already written out.
export function Thumbnail({ movie }: { movie: Movie }) {
  const { src, image } = usePicture(
    smallPicture(movie.posterUrl),
    smallPicture(movie.backdropUrl),
  );
  return (
    <span className="thumbnail" aria-hidden="true">
      {src ? <img {...image} alt="" loading="lazy" /> : <Film size={16} />}
    </span>
  );
}
export function PickBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded border border-primary/30 px-2 py-0.5 text-[.625rem] font-semibold uppercase tracking-wider text-primary">
      <Star size={10} />
      Suggestion
    </span>
  );
}
export function AgeBadge({ age }: { age: number | null }) {
  return (
    <span
      className={`inline-flex rounded border px-2 py-0.5 text-[.625rem] font-semibold uppercase tracking-wider ${age === null ? 'border-amber-500/30 text-warning' : 'border-border text-muted-foreground'}`}
    >
      {age === null ? 'Unclassified' : age === 0 ? 'All ages' : `${age}+`}
    </span>
  );
}
export function MovieCard({
  movie,
  // A repeat of another card in a looping row: for the pointer only.
  copy = false,
}: {
  movie: Movie;
  copy?: boolean;
}) {
  const preview = useHoverPreview();
  return (
    <article className="movie-card group relative min-w-0" {...preview.hover}>
      <Link
        to={`/movies/${movie.id}`}
        tabIndex={copy ? -1 : undefined}
        className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <div className="relative">
          <Poster movie={movie} />
          {preview.active && (
            <>
              <MoviePreview movie={movie} />
              {/* The same details are on the card and the film's page. */}
              <div aria-hidden="true" className="preview-caption">
                <p translate="no" className="preview-title">
                  {movie.title}
                </p>
                {movie.synopsis && <p>{movie.synopsis}</p>}
              </div>
            </>
          )}
        </div>
        <div className="mt-4 flex items-start justify-between gap-2">
          <h2
            translate="no"
            className="text-sm font-medium leading-5 group-hover:text-primary"
          >
            {movie.title}
          </h2>
          <ArrowUpRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
        </div>
      </Link>
      {preview.active && <SoundControl movie={movie} />}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{movie.year}</span>
        <span aria-hidden="true">·</span>
        <span>{movie.genres[0]}</span>
        <AgeBadge age={movie.minimumAge} />
        {movie.watchUrl && (
          <span className="inline-flex items-center gap-1 text-primary">
            <Play size={11} aria-hidden="true" />
            Full film
          </span>
        )}
      </div>
    </article>
  );
}
