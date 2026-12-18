import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Movie } from '@frame/contracts';
import { prefersCalm, useSettings } from '../lib/settings';
import { MovieCard } from './movie-card';
// A row that goes around in a loop. When its films don't all fit, the row is
// repeated three times and quietly jumps back to the middle copy, so neither
// direction ever ends. Only the middle copy is read out or reached by keyboard.
export function MovieRow({
  label,
  items,
}: {
  label: string;
  items: { movie: Movie; note?: string }[];
}) {
  const list = useRef<HTMLUListElement>(null);
  // Where a scroll that is still running will end.
  const target = useRef<number | null>(null);
  const [loop, setLoop] = useState(false);
  const { language } = useSettings();
  const count = items.length;
  const laps = loop ? [0, 1, 2] : [1];
  // Right-to-left pages scroll towards negative positions.
  const sign = language === 'ar' ? -1 : 1;
  const offset = (index: number) => {
    const cards = list.current!.children as HTMLCollectionOf<HTMLElement>;
    return Math.abs(cards[index]!.offsetLeft - cards[0]!.offsetLeft);
  };
  useEffect(() => {
    const element = list.current;
    if (!element || !count || !window.ResizeObserver) return;
    const observer = new ResizeObserver(() => {
      const cards = element.children as HTMLCollectionOf<HTMLElement>;
      const step =
        count > 1
          ? Math.abs(cards[1]!.offsetLeft - cards[0]!.offsetLeft)
          : element.clientWidth;
      setLoop(step * count > element.clientWidth + 1);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [count]);
  useLayoutEffect(() => {
    if (loop) list.current!.scrollLeft = sign * offset(count);
  }, [loop, count, sign]);
  useEffect(() => {
    const element = list.current;
    if (!element || !loop) return;
    let timer = 0;
    const settle = () => {
      const lap = offset(count);
      const position = Math.abs(element.scrollLeft);
      // This was the end of an earlier scroll; another is already under way.
      if (target.current !== null && Math.abs(position - target.current) > 4)
        return;
      target.current = null;
      if (position < lap * 0.5) element.scrollLeft = sign * (position + lap);
      else if (position >= lap * 1.5)
        element.scrollLeft = sign * (position - lap);
    };
    // Older browsers don't say when scrolling ends, so wait for a pause.
    const event = 'onscrollend' in window ? 'scrollend' : 'scroll';
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, event === 'scroll' ? 200 : 0);
    };
    // Scrolling by hand takes over from the arrows.
    const takeOver = () => {
      target.current = null;
    };
    element.addEventListener(event, onScroll, { passive: true });
    element.addEventListener('wheel', takeOver, { passive: true });
    element.addEventListener('pointerdown', takeOver);
    return () => {
      window.clearTimeout(timer);
      element.removeEventListener(event, onScroll);
      element.removeEventListener('wheel', takeOver);
      element.removeEventListener('pointerdown', takeOver);
    };
  }, [loop, count, sign]);
  const go = (direction: number) => {
    const element = list.current!;
    const lap = offset(count);
    const card = offset(1);
    const page = Math.max(1, Math.floor(element.clientWidth / card)) * card;
    const position = Math.abs(element.scrollLeft);
    let next = (target.current ?? position) + direction * page;
    const jump = next < 0 ? lap : next > lap * 2 ? -lap : 0;
    if (jump) element.scrollLeft = sign * (position + jump);
    next += jump;
    target.current = next;
    element.scrollTo({
      left: sign * next,
      behavior: prefersCalm() ? 'instant' : 'smooth',
    });
  };
  return (
    <div className="relative">
      <ul ref={list} className="shelf">
        {laps.flatMap((lap) =>
          items.map(({ movie, note }) => (
            <li key={`${lap}:${movie.id}`} aria-hidden={lap !== 1 || undefined}>
              <MovieCard movie={movie} copy={lap !== 1} />
              {note && (
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {note}
                </p>
              )}
            </li>
          )),
        )}
      </ul>
      {loop && (
        <>
          <button
            type="button"
            aria-label={`Scroll ${label} back`}
            onClick={() => go(-1)}
            className="slide-arrow row-arrow -start-3"
          >
            <ChevronLeft className="rtl:-scale-x-100" />
          </button>
          <button
            type="button"
            aria-label={`Scroll ${label} forward`}
            onClick={() => go(1)}
            className="slide-arrow row-arrow -end-3"
          >
            <ChevronRight className="rtl:-scale-x-100" />
          </button>
        </>
      )}
    </div>
  );
}
