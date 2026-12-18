import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Drama,
  Heart,
  Laugh,
  Palette,
  Rocket,
  Zap,
} from 'lucide-react';
import type { Movie, MovieQuery } from '@frame/contracts';
import { api } from '../lib/api';
import { useScope } from '../lib/session';
import { Button } from './ui/button';
import { ErrorState } from './common';
import { Backdrop } from './movie-card';
import { MovieRow } from './movie-row';
import { MoodPicker } from './moods';
import { MoviePreview, SoundControl, useHoverPreview } from './movie-preview';
const shelfSize = 16;
const featured = 8;
// Changes the first featured film and the rotating shelf once a day.
const today = () => Math.floor(Date.now() / 86_400_000);
function useMovies(query: Partial<MovieQuery>, enabled = true) {
  const scope = useScope();
  const search = new URLSearchParams(
    Object.entries({ pageSize: shelfSize, ...query }).map(([k, v]) => [
      k,
      String(v),
    ]),
  ).toString();
  return useQuery({
    queryKey: ['movies', scope, search],
    queryFn: ({ signal }) => api.movies(search, signal),
    enabled,
  });
}
const picksQuery = {
  collection: 'editors-picks',
  sort: 'createdAt',
  order: 'desc',
} as const;
const recentQuery = { sort: 'createdAt', order: 'desc' } as const;
function HeroSlide({
  movie,
  children,
}: {
  movie?: Movie;
  children?: ReactNode;
}) {
  return (
    <>
      {movie && <Backdrop movie={movie}>{children}</Backdrop>}
      <div className="hero-text relative max-w-xl">
        <p className="eyebrow mb-4">
          {movie ? 'FEATURED TONIGHT' : 'THE FRAME COLLECTION'}
        </p>
        <h1 className="text-4xl font-medium leading-[1.12] tracking-tight sm:text-5xl">
          <span>Your next</span>{' '}
          <span className="text-primary">favorite film.</span>
        </h1>
        {movie ? (
          <>
            <h2
              translate="no"
              className="hero-title mt-8 text-2xl font-semibold"
            >
              {movie.title}
            </h2>
            <p className="mt-2 text-xs text-muted-foreground">
              {[movie.year, ...movie.genres].join(' · ')}
            </p>
            {movie.synopsis && (
              <p className="hero-description mt-4 line-clamp-4 text-sm leading-7">
                {movie.synopsis}
              </p>
            )}
          </>
        ) : (
          <p className="mt-5 max-w-md text-sm leading-7 text-muted-foreground">
            Explore the catalog, save the films that catch your eye, and make
            room for a new favorite.
          </p>
        )}
        <div className="mt-7 flex flex-wrap gap-3">
          {movie && (
            <Button asChild size="lg">
              <Link to={`/movies/${movie.id}`}>
                Explore movie
                <ArrowRight className="rtl:-scale-x-100" />
              </Link>
            </Button>
          )}
          <Button asChild size="lg" variant={movie ? 'outline' : 'default'}>
            <Link to="/explore">Browse the collection</Link>
          </Button>
        </div>
      </div>
    </>
  );
}
export function FeaturedHero() {
  const picks = useMovies(picksQuery);
  const candidates = (
    picks.data?.data.filter((m) => m.backdropUrl) ?? []
  ).slice(0, featured);
  // "step" is the direction of the last move; the film it left slides out.
  const [{ moved, step }, setPosition] = useState({ moved: 0, step: 0 });
  const section = useRef<HTMLElement>(null);
  const preview = useHoverPreview();
  const count = candidates.length;
  const at = (position: number) =>
    count ? (((today() + position) % count) + count) % count : 0;
  const index = at(moved);
  const movie = candidates[index];
  const nearby = [at(moved - 1), at(moved + 1)]
    .map((i) => candidates[i]?.backdropUrl)
    .join(' ');
  // Ready before an arrow is pressed, so the slide never shows an empty frame.
  useEffect(() => {
    for (const url of nearby.split(' ').filter(Boolean)) {
      const image = new Image();
      image.referrerPolicy = 'no-referrer';
      image.src = url;
    }
  }, [nearby]);
  const go = (direction: number) => {
    setPosition({ moved: moved + direction, step: direction });
    preview.hover.onMouseLeave();
    if (section.current?.matches(':hover')) preview.hover.onMouseEnter();
  };
  if (picks.isPending)
    return (
      <div
        role="status"
        aria-label="Loading featured movie"
        className="hero on-dark animate-pulse motion-reduce:animate-none"
      />
    );
  return (
    <section
      ref={section}
      aria-label="Featured"
      className="hero on-dark"
      data-previewing={preview.active}
      style={{ '--step': step } as React.CSSProperties}
      {...preview.hover}
    >
      {step !== 0 && (
        <div
          key={moved - step}
          className="hero-slide leaving"
          inert
          aria-hidden
        >
          <HeroSlide movie={candidates[at(moved - step)]} />
        </div>
      )}
      <div
        key={moved}
        className={`hero-slide ${step ? 'arriving' : ''}`}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget)
            setPosition((now) => ({ ...now, step: 0 }));
        }}
      >
        <HeroSlide movie={movie}>
          {movie && preview.active && <MoviePreview movie={movie} />}
        </HeroSlide>
      </div>
      {movie && preview.active && <SoundControl movie={movie} />}
      {count > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous featured film"
            onClick={() => go(-1)}
            className="slide-arrow hero-arrow start-3"
          >
            <ChevronLeft className="rtl:-scale-x-100" />
          </button>
          <button
            type="button"
            aria-label="Next featured film"
            onClick={() => go(1)}
            className="slide-arrow hero-arrow end-3"
          >
            <ChevronRight className="rtl:-scale-x-100" />
          </button>
          <p
            aria-live="polite"
            translate="no"
            className="absolute bottom-5 end-6 text-xs tabular-nums text-foreground/80"
          >
            <span className="sr-only">{movie?.title} </span>
            {index + 1} / {count}
          </p>
        </>
      )}
    </section>
  );
}
function Shelf({
  title,
  eyebrow,
  action,
  children,
  result,
  empty,
}: {
  title: string;
  eyebrow?: string;
  action?: ReactNode;
  children?: ReactNode;
  result: ReturnType<typeof useMovies>;
  empty?: ReactNode;
}) {
  const movies = result.data?.data ?? [];
  // The page reports a failure to load once, for the whole catalog.
  if (result.error || (!result.isPending && !movies.length && !empty))
    return null;
  return (
    <section aria-label={title} className="mb-14">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
          <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        </div>
        {action}
      </header>
      {children}
      {result.isPending ? (
        <div role="status" aria-label={`Loading ${title}`} className="shelf">
          {[0, 1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="aspect-[2/3] animate-pulse rounded-xl bg-accent motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : movies.length ? (
        <MovieRow label={title} items={movies.map((movie) => ({ movie }))} />
      ) : (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          {empty}
        </p>
      )}
    </section>
  );
}
// Values match catalog genres exactly; labels and moods are presentation only.
const genres = [
  {
    value: 'Science Fiction',
    label: 'Sci-Fi',
    mood: 'Other worlds',
    icon: Rocket,
  },
  { value: 'Drama', label: 'Drama', mood: 'Something moving', icon: Drama },
  { value: 'Comedy', label: 'Comedy', mood: 'A good laugh', icon: Laugh },
  {
    value: 'Thriller',
    label: 'Thriller',
    mood: 'Edge of your seat',
    icon: Zap,
  },
  {
    value: 'Adventure',
    label: 'Adventure',
    mood: 'A great escape',
    icon: Compass,
  },
  {
    value: 'Romance',
    label: 'Romance',
    mood: 'Matters of the heart',
    icon: Heart,
  },
  {
    value: 'Animated',
    label: 'Animation',
    mood: 'Drawn to life',
    icon: Palette,
  },
];
function GenreShelf() {
  const [selected, setSelected] = useState(genres[0]!);
  const result = useMovies({ genre: selected.value });
  return (
    <Shelf
      title="Explore by genre"
      result={result}
      empty={`No ${selected.label} movies are available to you yet. Try another genre.`}
      action={
        <Button asChild variant="ghost" size="sm">
          <Link to={`/explore?genre=${encodeURIComponent(selected.value)}`}>
            View all
          </Link>
        </Button>
      }
    >
      <div role="group" aria-label="Genres" className="genre-grid">
        {genres.map((genre) => (
          <button
            key={genre.value}
            type="button"
            aria-pressed={genre === selected}
            onClick={() => setSelected(genre)}
            className="genre-tile"
          >
            <genre.icon size={20} aria-hidden="true" />
            <span className="text-sm font-semibold">{genre.label}</span>
            <span className="text-xs text-muted-foreground">{genre.mood}</span>
          </button>
        ))}
      </div>
    </Shelf>
  );
}
export function Discovery() {
  const picks = useMovies(picksQuery);
  const recent = useMovies(recentQuery);
  // Walks through the catalog a page a day. Skipped when the shelves above
  // already show everything this viewer can see.
  const total = recent.data?.pagination.total ?? 0;
  const pages = Math.floor(total / shelfSize);
  const surprise = useMovies(
    { page: 1 + (today() % Math.max(1, pages)) },
    total > shelfSize,
  );
  return (
    <>
      <FeaturedHero />
      {recent.error && (
        <ErrorState error={recent.error} retry={() => void recent.refetch()} />
      )}
      <Shelf
        title="Suggestions"
        result={picks}
        action={
          <Button asChild variant="ghost" size="sm">
            <Link
              to="/explore?collection=editors-picks"
              aria-label="View all suggestions"
            >
              View all
            </Link>
          </Button>
        }
      />
      <div className="mb-14">
        <MoodPicker />
      </div>
      <Shelf title="Recently added" result={recent} />
      <GenreShelf />
      {total > shelfSize && (
        <Shelf
          eyebrow="A DIFFERENT SELECTION EVERY DAY"
          title="Discover something new"
          result={surprise}
        />
      )}
    </>
  );
}
