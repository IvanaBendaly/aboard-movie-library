import { useMutation } from '@tanstack/react-query';
import { Plus, Sparkles } from 'lucide-react';
import {
  maxMoods,
  moodSuggestionInputSchema,
  type Mood,
  type MoodSuggestionInput,
  type Movie,
} from '@frame/contracts';
import { api } from '../lib/api';
import { AiError } from './ai';
import { MoodChips, toggleMood } from './moods';
import { Button } from './ui/button';
// Moods for the film in the form. They are saved, and count as reviewed, only
// if the admin decided on them: "value" stays undefined until then.
export function MoodEditor({
  movie,
  film,
  value,
  onChange,
}: {
  movie?: Movie;
  // The genres and description as they are in the form now.
  film: MoodSuggestionInput;
  value?: Mood[];
  onChange: (moods: Mood[] | undefined) => void;
}) {
  const lookup = useMutation({
    mutationFn: async (input: MoodSuggestionInput) => ({
      input,
      ...(await api.suggestMoods(input)),
    }),
  });
  const selected = value ?? movie?.moods ?? [];
  const full = selected.length >= maxMoods;
  const reviewed = !!movie?.moodsReviewedAt;
  const input = moodSuggestionInputSchema.safeParse(film).data;
  // Suggestions are only offered for the text they were made from.
  const stale =
    !!lookup.data &&
    JSON.stringify(input) !== JSON.stringify(lookup.data.input);
  const suggested = stale ? [] : (lookup.data?.moods ?? []);
  const open = suggested.filter((mood) => !selected.includes(mood));
  const add = (moods: Mood[]) =>
    onChange([...selected, ...moods].slice(0, maxMoods));
  return (
    <fieldset className="mt-6 rounded-xl border border-border p-5">
      <legend className="px-2 text-sm font-semibold">Moods</legend>
      <p className="mb-4 text-sm leading-6 text-muted-foreground">
        {`Choose up to ${maxMoods}, or none. Your choice is saved with the film and is never replaced automatically.`}
      </p>
      <MoodChips
        label="Choose moods"
        selected={selected}
        full={full}
        onToggle={(mood) => onChange(toggleMood(selected, mood))}
      />
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p role="status" className="text-xs leading-5 text-muted-foreground">
          {value
            ? selected.length
              ? 'These moods will be saved as reviewed.'
              : 'The film will be saved with no moods, as reviewed.'
            : reviewed
              ? 'Reviewed by an admin.'
              : movie
                ? 'Chosen automatically, not reviewed yet. They may change when the genres or description do.'
                : 'Not chosen yet. If you leave this as it is, moods are added automatically.'}
        </p>
        {value ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onChange(undefined)}
          >
            Undo mood changes
          </Button>
        ) : (
          !reviewed && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onChange(selected)}
            >
              {selected.length ? 'Mark as reviewed' : 'Save without moods'}
            </Button>
          )
        )}
      </div>
      <div className="mt-5 border-t border-border pt-5">
        <Button
          type="button"
          variant="outline"
          disabled={!input || lookup.isPending}
          aria-describedby="mood-suggestions-help"
          onClick={() => input && lookup.mutate(input)}
        >
          <Sparkles />
          {lookup.isPending
            ? 'Suggesting moods…'
            : lookup.data
              ? 'Refresh suggestions'
              : 'Suggest moods with AI'}
        </Button>
        <p id="mood-suggestions-help" className="field-help mt-3">
          {input
            ? 'A free model on this server reads the genres and description above, saved or not. You decide what to keep.'
            : 'Add at least one genre and a description first.'}
        </p>
        <div aria-live="polite">
          {lookup.error && !lookup.isPending && (
            <AiError error={lookup.error} />
          )}
          {stale && !lookup.isPending && (
            <p className="mt-4 text-sm text-warning">
              The genres or description changed, so the earlier suggestions no
              longer apply. Refresh them if you need to.
            </p>
          )}
          {lookup.data && !stale && !lookup.isPending && (
            <div className="mt-4">
              {!suggested.length ? (
                <p className="text-sm text-muted-foreground">
                  The model found no clear mood. Choose them yourself, or add
                  more to the description.
                </p>
              ) : (
                <>
                  <p className="mb-3 text-sm font-medium">Suggested by AI</p>
                  <ul
                    aria-label="Suggested moods"
                    className="flex flex-wrap items-center gap-2"
                  >
                    {suggested.map((mood) => (
                      <li key={mood}>
                        {open.includes(mood) ? (
                          <button
                            type="button"
                            aria-label={`Add ${mood}`}
                            disabled={full}
                            onClick={() => add([mood])}
                            className="chip suggested"
                          >
                            <Plus size={14} aria-hidden="true" />
                            {mood}
                          </button>
                        ) : (
                          <span className="tag">{`${mood} · added`}</span>
                        )}
                      </li>
                    ))}
                    {open.length > 1 && (
                      <li>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={selected.length + open.length > maxMoods}
                          onClick={() => add(open)}
                        >
                          Add all
                        </Button>
                      </li>
                    )}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </fieldset>
  );
}
