import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Bookmark, Check, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { useScope, useSession } from '../lib/session';
import { Button } from './ui/button';
import { ErrorState } from './common';
export function LibraryActions({
  movieId,
  knownStatus,
}: {
  movieId: string;
  knownStatus?: 'WATCHLIST' | 'WATCHED';
}) {
  const { user } = useSession();
  const scope = useScope();
  const client = useQueryClient();
  const membership = useQuery({
    queryKey: ['membership', scope, movieId],
    queryFn: ({ signal }) => api.membership(movieId, signal),
    enabled: !!user && knownStatus === undefined,
  });
  const status = knownStatus ?? membership.data?.status;
  const mutation = useMutation({
    mutationFn: async (action: 'save' | 'remove' | 'WATCHLIST' | 'WATCHED') => {
      if (action === 'save') await api.save(movieId);
      else if (action === 'remove') await api.remove(movieId);
      else {
        if (!status) await api.save(movieId);
        await api.status(movieId, action);
      }
      return action;
    },
    onSuccess: async (action) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['membership', scope, movieId] }),
        client.invalidateQueries({ queryKey: ['library', scope] }),
      ]);
      toast.success(
        action === 'remove'
          ? 'Removed from your library.'
          : action === 'WATCHED'
            ? 'Marked as watched.'
            : 'Saved to your watchlist.',
      );
    },
    onError: (error) => toast.error(error.message),
  });
  if (!user)
    return (
      <Button asChild>
        <Link to={`/login?next=${encodeURIComponent(`/movies/${movieId}`)}`}>
          <Bookmark />
          Sign in to save
        </Link>
      </Button>
    );
  if (knownStatus === undefined && membership.isPending)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Checking your library…
      </p>
    );
  if (membership.error && knownStatus === undefined)
    return (
      <ErrorState
        error={membership.error}
        retry={() => void membership.refetch()}
      />
    );
  return (
    <div
      className="flex flex-wrap gap-2 [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:h-auto [&_button]:min-h-10 [&_button]:py-2"
      aria-busy={mutation.isPending}
    >
      {status ? (
        <>
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={() =>
              mutation.mutate(status === 'WATCHED' ? 'WATCHLIST' : 'WATCHED')
            }
          >
            <Check />
            {status === 'WATCHED' ? 'Move to watchlist' : 'Mark watched'}
          </Button>
          <Button
            variant="ghost"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate('remove')}
            aria-label="Remove from library"
          >
            <Trash2 />
            Remove
          </Button>
        </>
      ) : (
        <>
          <Button
            disabled={mutation.isPending}
            onClick={() => mutation.mutate('save')}
          >
            <Bookmark />
            Add to watchlist
          </Button>
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate('WATCHED')}
          >
            <Check />
            Mark watched
          </Button>
        </>
      )}
      {status === 'WATCHED' && (
        <span className="flex items-center gap-1 text-xs text-primary">
          <Check size={14} />
          Watched
        </span>
      )}
    </div>
  );
}
