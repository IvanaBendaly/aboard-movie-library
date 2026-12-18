import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { MetadataInput } from '@frame/contracts';
import { api } from '../lib/api';
import { AiError, AiPanel } from './ai';
import { Button } from './ui/button';
type Field = 'year' | 'director' | 'genres' | 'runtimeMinutes' | 'synopsis';
const labels: Record<Field, string> = {
  year: 'Release year',
  director: 'Director',
  genres: 'Genres',
  runtimeMinutes: 'Runtime (minutes)',
  synopsis: 'Description (AI-written)',
};
// Suggestions only fill the form. An admin still reviews and saves it.
export function MetadataAssistant({
  read,
  apply,
}: {
  // Null when the form has no title yet.
  read: () => MetadataInput | null;
  apply: (field: Field, value: string) => void;
}) {
  const lookup = useMutation({ mutationFn: api.metadata });
  const suggestion = lookup.data?.suggestion;
  const values = suggestion
    ? (Object.keys(labels) as Field[]).flatMap((field) => {
        const value = suggestion[field];
        const text = Array.isArray(value)
          ? value.join(', ')
          : (value?.toString() ?? '');
        return text ? [{ field, text }] : [];
      })
    : [];
  return (
    <AiPanel
      title="Admin Copilot"
      description="Enter a title and year, then look up its details and check for duplicates. Facts come from Wikidata. Nothing is saved until you review the form and save it, and age ratings are always yours to set."
    >
      <Button
        type="button"
        variant="outline"
        className="mt-5"
        disabled={lookup.isPending}
        onClick={() => {
          const input = read();
          if (input) lookup.mutate(input);
        }}
      >
        {lookup.isPending ? 'Looking up…' : 'Look up details'}
      </Button>
      <div aria-live="polite">
        {lookup.error && <AiError error={lookup.error} />}
        {lookup.data && (
          <>
            {lookup.data.duplicates.length > 0 ? (
              <div className="mt-5 rounded-lg border border-amber-400/25 bg-amber-400/5 p-4 text-sm text-warning">
                <p className="font-medium">
                  This may already be in the catalog
                </p>
                <ul className="mt-2 space-y-1">
                  {lookup.data.duplicates.map((movie) => (
                    <li key={movie.id}>
                      <Link
                        className="underline underline-offset-4"
                        to={`/admin/movies/${movie.id}/edit`}
                      >
                        <span translate="no">
                          {movie.title} ({movie.year})
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-5 text-sm text-muted-foreground">
                No similar titles in the catalog.
              </p>
            )}
            {suggestion ? (
              <>
                <dl className="mt-5 divide-y divide-border">
                  {values.map(({ field, text }) => (
                    <div
                      key={field}
                      className="flex flex-wrap items-start justify-between gap-3 py-3"
                    >
                      <div className="min-w-0 flex-1 basis-56">
                        <dt className="text-xs text-muted-foreground">
                          {labels[field]}
                        </dt>
                        <dd className="mt-1 text-sm leading-6">{text}</dd>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Use ${labels[field]}`}
                        onClick={() => apply(field, text)}
                      >
                        Use
                      </Button>
                    </div>
                  ))}
                </dl>
                <a
                  href={suggestion.reference.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-xs text-primary underline underline-offset-4"
                >
                  Source: {suggestion.reference.title}
                </a>
                {!suggestion.synopsis && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No description was written. Add your own.
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                No single film matches this title and year. Check both, or fill
                in the details yourself.
              </p>
            )}
          </>
        )}
      </div>
    </AiPanel>
  );
}
