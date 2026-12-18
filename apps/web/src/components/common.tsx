import type { ReactNode } from 'react';
import { Film, ArrowLeft, ArrowRight, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from './ui/button';
import { ApiError } from '../lib/api';
export function PageHeading({
  as: Heading = 'h1',
  eyebrow,
  title,
  description,
  action,
}: {
  as?: 'h1' | 'h2';
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-5">
      <div>
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <Heading className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {title}
        </Heading>
        {description && (
          <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action}
    </header>
  );
}
export function Loading({ label = 'Loading movies…' }: { label?: string }) {
  return (
    <div role="status" className="py-8">
      <p className="mb-5 text-sm text-muted-foreground">{label}</p>
      <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <div
            key={n}
            className="aspect-[2/3] animate-pulse rounded-xl bg-accent motion-reduce:animate-none"
          />
        ))}
      </div>
    </div>
  );
}
export function ErrorState({
  error,
  retry,
}: {
  error: Error;
  retry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="my-6 rounded-xl border border-destructive/40 bg-destructive/5 p-6"
    >
      <AlertCircle className="mb-3 text-danger" />
      <h2 className="font-medium">Something needs another try</h2>
      <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
      {error instanceof ApiError && error.requestId && (
        <p className="mt-2 break-all text-xs text-muted-foreground">
          {`Reference: ${error.requestId}`}
        </p>
      )}
      {retry && (
        <Button variant="outline" className="mt-4" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-dashed border-border py-16 px-6 text-center">
      <Film className="mx-auto mb-5 size-9 text-primary/70" />
      <h2 className="text-xl font-medium">{title}</h2>
      <div className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
        {children}
      </div>
      {action && <div className="mt-6">{action}</div>}
    </section>
  );
}
export function Pagination({
  page,
  totalPages,
  total,
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPage: (page: number) => void;
}) {
  return (
    <nav
      aria-label="Pagination"
      className="mt-9 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6"
    >
      <p className="text-sm text-muted-foreground">
        {`${total} ${total === 1 ? 'movie' : 'movies'} · Page ${page} of ${Math.max(1, totalPages)}`}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ArrowLeft className="rtl:-scale-x-100" />
          Previous
        </Button>
        <Button
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
        >
          Next
          <ArrowRight className="rtl:-scale-x-100" />
        </Button>
      </div>
    </nav>
  );
}
export function BackLink({
  to = '/',
  children = 'Back to Discover',
}: {
  to?: string;
  children?: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft size={16} className="rtl:-scale-x-100" />
      {children}
    </Link>
  );
}
