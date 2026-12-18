import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  metadataInputSchema,
  movieInputSchema,
  posterUrlSchema,
  type Movie,
} from '@frame/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { useScope } from '../lib/session';
import {
  BackLink,
  ErrorState,
  Loading,
  PageHeading,
} from '../components/common';
import { Input } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { MoodEditor } from '../components/mood-editor';
import { MetadataAssistant } from '../components/metadata-assistant';
const optionalUrl = z
  .string()
  .trim()
  .transform((v) => v || null)
  .pipe(posterUrlSchema.nullable());
const splitGenres = (text: string) =>
  text
    .split(',')
    .map((genre) => genre.trim())
    .filter(Boolean);
export const editorSchema = z.object({
  title: movieInputSchema.shape.title,
  year: z
    .string()
    .min(1, 'Enter a year')
    .transform(Number)
    .pipe(z.number().int().min(1888).max(2100)),
  director: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(z.string().max(200).nullable()),
  genres: z.string().transform(splitGenres).pipe(movieInputSchema.shape.genres),
  synopsis: z.string().max(5000),
  runtimeMinutes: z
    .string()
    .transform((v) => (v.trim() ? Number(v) : null))
    .pipe(z.number().int().min(1).max(1500).nullable()),
  minimumAge: z
    .string()
    .transform((v) => (v === '' ? null : Number(v)))
    .pipe(z.number().int().min(0).max(21).nullable()),
  posterUrl: optionalUrl,
  backdropUrl: optionalUrl,
  artworkCredit: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(z.string().max(1000).nullable()),
  artworkSource: optionalUrl,
  editorialPick: z.boolean(),
  watchUrl: optionalUrl,
  trailerUrl: optionalUrl,
  // Undefined unless an admin decided on the moods, so that saving something
  // else doesn't count as reviewing them.
  moods: movieInputSchema.shape.moods,
});
export function MovieEditor() {
  const { id } = useParams();
  const scope = useScope();
  const result = useQuery({
    queryKey: ['movie', scope, id],
    queryFn: ({ signal }) => api.movie(id!, signal),
    enabled: !!id,
  });
  if (id && result.isPending) return <Loading label="Loading movie editor…" />;
  if (id && result.error)
    return (
      <ErrorState error={result.error} retry={() => void result.refetch()} />
    );
  return <EditorForm key={id ?? 'new'} movie={result.data} />;
}
function EditorForm({ movie }: { movie?: Movie }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const form = useForm<
    z.input<typeof editorSchema>,
    unknown,
    z.output<typeof editorSchema>
  >({
    resolver: zodResolver(editorSchema),
    defaultValues: {
      title: movie?.title ?? '',
      year: movie ? String(movie.year) : '',
      director: movie?.director ?? '',
      genres: movie?.genres.join(', ') ?? '',
      synopsis: movie?.synopsis ?? '',
      runtimeMinutes: movie?.runtimeMinutes?.toString() ?? '',
      minimumAge: movie?.minimumAge?.toString() ?? '',
      posterUrl: movie?.posterUrl ?? '',
      backdropUrl: movie?.backdropUrl ?? '',
      artworkCredit: movie?.artworkCredit ?? '',
      artworkSource: movie?.artworkSource ?? '',
      editorialPick: movie?.editorialPick ?? false,
      watchUrl: movie?.watchUrl ?? '',
      trailerUrl: movie?.trailerUrl ?? '',
    },
  });
  const [genres, synopsis, moods] = useWatch({
    control: form.control,
    name: ['genres', 'synopsis', 'moods'],
  });
  const mutation = useMutation({
    mutationFn: (values: z.output<typeof editorSchema>) =>
      movie ? api.update(movie.id, values) : api.create(values),
    onSuccess: async (saved) => {
      await client.invalidateQueries({
        predicate: (q) => q.queryKey[0] !== 'session',
      });
      toast.success(movie ? 'Movie updated.' : 'Movie added.');
      navigate(`/movies/${saved.id}`);
    },
  });
  const fields = [
    { name: 'title', label: 'Title', type: 'text', required: true },
    { name: 'year', label: 'Release year', type: 'number', required: true },
    { name: 'director', label: 'Director', type: 'text' },
    { name: 'genres', label: 'Genres', type: 'text', required: true },
    { name: 'runtimeMinutes', label: 'Runtime (minutes)', type: 'number' },
    { name: 'posterUrl', label: 'Poster image URL (HTTPS)', type: 'url' },
    { name: 'backdropUrl', label: 'Backdrop image URL (HTTPS)', type: 'url' },
    { name: 'artworkCredit', label: 'Artwork credit', type: 'text' },
    { name: 'artworkSource', label: 'Artwork source URL (HTTPS)', type: 'url' },
    { name: 'watchUrl', label: 'Full movie URL (HTTPS)', type: 'url' },
    { name: 'trailerUrl', label: 'Trailer URL (HTTPS)', type: 'url' },
  ] as const;
  return (
    <div className="mx-auto max-w-3xl">
      <BackLink to="/admin">Back to catalog management</BackLink>
      <PageHeading
        eyebrow="CATALOG EDITOR"
        title={movie ? 'Edit movie' : 'Add a movie'}
        description="Use verified metadata. Leave unknown information blank rather than guessing."
      />
      <div className="mb-6">
        <MetadataAssistant
          read={() => {
            const year = Number(form.getValues('year'));
            const input = metadataInputSchema.safeParse({
              title: form.getValues('title').trim(),
              year: year >= 1888 && year <= 2100 ? year : null,
              movieId: movie?.id ?? null,
            });
            if (!input.success) void form.trigger('title');
            return input.data ?? null;
          }}
          apply={(field, value) =>
            form.setValue(field, value, {
              shouldDirty: true,
              shouldValidate: true,
            })
          }
        />
      </div>
      <form
        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        noValidate
        className="rounded-2xl border border-border bg-card p-6 sm:p-8"
      >
        <div className="grid gap-6 sm:grid-cols-2">
          {fields.map((field) => (
            <label key={field.name} className="field-label">
              {field.label}
              {'required' in field ? ' *' : ''}
              <Input
                {...form.register(field.name)}
                type={field.type}
                aria-invalid={!!form.formState.errors[field.name]}
                aria-describedby={`${field.name}-error`}
              />
              <span id={`${field.name}-error`} className="field-error">
                {form.formState.errors[field.name]?.message}
              </span>
              {field.name === 'genres' && (
                <span className="field-help">
                  Separate genres with commas, e.g. Drama, Thriller.
                </span>
              )}
              {field.name === 'watchUrl' && (
                <span className="field-help">
                  Only link films that are free to share, such as public-domain
                  titles. Video files play on the page; other links open in a
                  new tab.
                </span>
              )}
              {field.name === 'posterUrl' && (
                <span className="field-help">
                  Use artwork you have permission to display. Images load from
                  this address in viewers’ browsers.
                </span>
              )}
            </label>
          ))}
        </div>
        <label className="field-label mt-6">
          Description
          <textarea
            {...form.register('synopsis')}
            rows={5}
            className="select h-auto resize-y p-3"
            aria-invalid={!!form.formState.errors.synopsis}
            aria-describedby="synopsis-error"
          />
          <span id="synopsis-error" className="field-error">
            {form.formState.errors.synopsis?.message}
          </span>
        </label>
        <MoodEditor
          movie={movie}
          film={{ genres: splitGenres(genres), synopsis }}
          value={moods}
          onChange={(next) =>
            form.setValue('moods', next, { shouldDirty: true })
          }
        />
        <label className="mt-6 flex items-start gap-3 text-sm font-medium">
          <input
            type="checkbox"
            {...form.register('editorialPick')}
            aria-label="Feature in suggestions"
            aria-describedby="pick-help"
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span>
            Feature in suggestions
            <span id="pick-help" className="field-help mt-1 block">
              Highlighted on Discover for viewers who meet the age
              classification. A backdrop lets it lead the page.
            </span>
          </span>
        </label>
        <fieldset className="mt-6 rounded-xl border border-amber-500/25 bg-amber-400/5 p-5">
          <legend className="px-2 text-sm font-semibold text-warning">
            Age classification
          </legend>
          <p
            id="classification-help"
            className="mb-4 text-sm leading-6 text-muted-foreground"
          >
            Unclassified movies are hidden from members and visitors. Set a
            minimum age only after reviewing the film’s suitability.
          </p>
          <label className="field-label max-w-xs">
            Minimum viewer age
            <select
              {...form.register('minimumAge')}
              className="select"
              aria-describedby="classification-help age-error"
            >
              <option value="">Unclassified · review needed</option>
              {Array.from({ length: 22 }, (_, age) => (
                <option key={age} value={age}>
                  {age === 0 ? '0 · All ages' : `${age}+`}
                </option>
              ))}
            </select>
            <span id="age-error" className="field-error">
              {form.formState.errors.minimumAge?.message}
            </span>
          </label>
        </fieldset>
        {mutation.error && <ErrorState error={mutation.error} />}
        <div className="mt-8 flex flex-wrap justify-end gap-3">
          <Button variant="outline" asChild>
            <Link to="/admin">Cancel</Link>
          </Button>
          <Button type="submit" disabled={mutation.isPending}>
            <Save />
            {mutation.isPending
              ? 'Saving…'
              : movie
                ? 'Save changes'
                : 'Create movie'}
          </Button>
        </div>
      </form>
    </div>
  );
}
