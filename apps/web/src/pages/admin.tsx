import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, ArrowUpRight } from 'lucide-react';
import { toast } from 'sonner';
import type { Movie } from '@frame/contracts';
import { api } from '../lib/api';
import { useCatalog, CatalogFilters } from './explore';
import {
  PageHeading,
  Loading,
  ErrorState,
  EmptyState,
  Pagination,
} from '../components/common';
import { AgeBadge, PickBadge, Thumbnail } from '../components/movie-card';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '../components/ui/dialog';
export function Admin() {
  const { params, setParams, result } = useCatalog();
  const client = useQueryClient();
  const [deleting, setDeleting] = useState<Movie | null>(null);
  const mutation = useMutation({
    mutationFn: api.delete,
    onSuccess: async () => {
      setDeleting(null);
      await client.invalidateQueries({
        predicate: (q) => q.queryKey[0] !== 'session',
      });
      toast.success('Movie deleted from the catalog and all libraries.');
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <>
      <PageHeading
        eyebrow="CATALOG MANAGEMENT"
        title="Admin Dashboard"
        description="Keep the collection useful, accurate, and age-appropriate. Unclassified movies stay hidden until you review them."
        action={
          <Button asChild>
            <Link to="/admin/movies/new">
              <Plus />
              Add movie
            </Link>
          </Button>
        }
      />
      <CatalogFilters params={params} onChange={setParams} />
      {result.isPending ? (
        <Loading label="Loading catalog management…" />
      ) : result.error ? (
        <ErrorState error={result.error} retry={() => void result.refetch()} />
      ) : result.data?.data.length ? (
        <>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[650px] text-start text-sm">
              <caption className="sr-only">Manage catalog movies</caption>
              <thead className="bg-card text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  {['Movie', 'Year', 'Genres', 'Age review', 'Actions'].map(
                    (h) => (
                      <th
                        scope="col"
                        key={h}
                        className="px-5 py-4 text-start font-medium"
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {result.data.data.map((movie) => (
                  <tr
                    key={movie.id}
                    className="border-t border-border hover:bg-card/60"
                  >
                    <th
                      scope="row"
                      className="px-5 py-3 text-start font-medium"
                    >
                      <div className="flex items-center gap-4">
                        <Thumbnail movie={movie} />
                        <div className="min-w-0">
                          <Link
                            className="hover:text-primary"
                            to={`/movies/${movie.id}`}
                          >
                            <span translate="no">{movie.title}</span>
                          </Link>
                          <p className="mt-1 text-xs font-normal text-muted-foreground">
                            {movie.director ? (
                              <span translate="no">{movie.director}</span>
                            ) : (
                              'Director not listed'
                            )}
                          </p>
                        </div>
                      </div>
                    </th>
                    <td className="px-5 py-4 text-muted-foreground">
                      {movie.year}
                    </td>
                    <td className="px-5 py-4 text-muted-foreground">
                      {movie.genres.join(', ')}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-2">
                        <AgeBadge age={movie.minimumAge} />
                        {movie.editorialPick && <PickBadge />}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex gap-1">
                        <Button asChild variant="ghost" size="icon">
                          <Link
                            to={`/movies/${movie.id}`}
                            aria-label={`View ${movie.title}`}
                          >
                            <ArrowUpRight />
                          </Link>
                        </Button>
                        <Button asChild variant="ghost" size="icon">
                          <Link
                            to={`/admin/movies/${movie.id}/edit`}
                            aria-label={`Edit ${movie.title}`}
                          >
                            <Pencil />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${movie.title}`}
                          onClick={() => setDeleting(movie)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            {...result.data.pagination}
            onPage={(page) => {
              const p = new URLSearchParams(params);
              p.set('page', String(page));
              setParams(p);
            }}
          />
        </>
      ) : (
        <EmptyState
          title="No matching catalog records"
          action={
            <Button onClick={() => setParams({})} variant="outline">
              Reset filters
            </Button>
          }
        >
          Adjust the filters or add a movie to the collection.
        </EmptyState>
      )}
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setDeleting(null);
        }}
      >
        <DialogContent>
          <DialogTitle className="pe-5 text-xl font-semibold">
            Delete this movie?
          </DialogTitle>
          <DialogDescription className="mt-3 text-sm leading-6 text-muted-foreground">
            “{deleting?.title}” will be removed from the catalog and every
            user’s library. This cannot be undone.
          </DialogDescription>
          <div className="mt-6 flex justify-end gap-3">
            <Button
              variant="outline"
              onClick={() => setDeleting(null)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={mutation.isPending}
              onClick={() => deleting && mutation.mutate(deleting.id)}
            >
              {mutation.isPending ? 'Deleting…' : 'Delete movie'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
