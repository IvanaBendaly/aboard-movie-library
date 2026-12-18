import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { moods, type Mood } from '@frame/contracts';
import { api } from '../lib/api';
import { useScope } from '../lib/session';
import { AiError, AiPanel, sourceNote } from './ai';
import { MovieRow } from './movie-row';
import { Button } from './ui/button';
import { Input } from './ui/input';
export const toggleMood = (selected: Mood[], mood: Mood) =>
  selected.includes(mood)
    ? selected.filter((other) => other !== mood)
    : [...selected, mood];
export function MoodChips({
  label = 'Moods',
  selected,
  full = false,
  onToggle,
}: {
  label?: string;
  selected: Mood[];
  // No more can be added, only removed.
  full?: boolean;
  onToggle: (mood: Mood) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {moods.map((mood) => (
        <button
          key={mood}
          type="button"
          aria-pressed={selected.includes(mood)}
          disabled={full && !selected.includes(mood)}
          onClick={() => onToggle(mood)}
          className="chip"
        >
          {selected.includes(mood) && <Check size={14} aria-hidden="true" />}
          {mood}
        </button>
      ))}
    </div>
  );
}
export function MoodPicker() {
  const scope = useScope();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState<{ moods: Mood[]; mood?: string }>({
    moods: [],
  });
  const result = useQuery({
    queryKey: ['mood', scope, asked],
    queryFn: () => api.recommend({ basis: 'mood', ...asked }),
    enabled: !!asked.mood || asked.moods.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 300_000,
  });
  const current = result.isPlaceholderData ? undefined : result.data;
  // Includes the moods recognized in the person's own words.
  const selected = (asked.mood && current?.moods) || asked.moods;
  const active = !!asked.mood || asked.moods.length > 0;
  const clear = () => {
    setText('');
    setAsked({ moods: [] });
  };
  return (
    <AiPanel
      title="Tell us your mood"
      description="Pick as many moods as you like, or describe the evening you have in mind. Films that match the most moods come first."
    >
      <div className="mt-5">
        <MoodChips
          selected={selected}
          onToggle={(mood) => {
            setText('');
            setAsked({ moods: toggleMood(selected, mood) });
          }}
        />
      </div>
      <form
        className="mt-4 flex max-w-3xl flex-wrap gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim().length > 1)
            setAsked({
              // Keep moods picked by hand, not ones read from earlier words.
              moods: asked.mood ? [] : asked.moods,
              mood: text.trim(),
            });
        }}
      >
        <Input
          aria-label="Your mood"
          placeholder="Something warm and funny for a rainy evening"
          value={text}
          maxLength={200}
          onChange={(event) => setText(event.target.value)}
          className="min-w-0 flex-1 basis-60"
        />
        <Button
          type="submit"
          className="h-11"
          disabled={result.isFetching || text.trim().length < 2}
        >
          {result.isFetching ? 'Choosing…' : 'Suggest films'}
        </Button>
      </form>
      <div aria-live="polite">
        {active && result.error && <AiError error={result.error} />}
        {active && result.data && !result.error && (
          <div className="mt-6" aria-busy={result.isFetching}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
              <p>{sourceNote(result.data)}</p>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" onClick={clear}>
                  Clear
                </Button>
                {selected.length > 0 && (
                  <Button asChild variant="ghost" size="sm">
                    <Link
                      to={`/explore?moods=${encodeURIComponent(selected.join(','))}`}
                    >
                      See every match
                      <ArrowRight className="rtl:-scale-x-100" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
            {result.data.data.length ? (
              <MovieRow
                label="films for your mood"
                items={result.data.data.map(({ movie, reason }) => ({
                  movie,
                  note: reason,
                }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                No films match yet. Try another mood.
              </p>
            )}
          </div>
        )}
      </div>
    </AiPanel>
  );
}
