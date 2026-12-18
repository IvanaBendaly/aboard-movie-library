import { useEffect, useRef, Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation, Navigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  Compass,
  LayoutDashboard,
  Film,
  Newspaper,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { useSession, useScope } from '../lib/session';
import { api } from '../lib/api';
import { Button } from './ui/button';
import { Loading, ErrorState } from './common';
import { Chatbot } from './chatbot';
import { LanguagePicker } from './language-picker';
import { ProfileMenu } from './profile-menu';
export function Layout() {
  const { user, pending, error, refresh } = useSession();
  const scope = useScope();
  const client = useQueryClient();
  const location = useLocation();
  const main = useRef<HTMLElement>(null);
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: async () => {
      await client.cancelQueries();
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
      client.setQueryData(['session'], null);
      toast.success('You’re signed out.');
    },
    onError: (e) => toast.error(e.message),
  });
  useEffect(() => {
    main.current?.focus();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname]);
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="relative border-b border-border bg-background/60">
        <div className="flex min-h-20 flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
          <Link
            to="/"
            aria-label="FRAME home"
            className="flex items-center gap-2.5 text-xl font-bold"
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Film size={19} />
            </span>
            <span translate="no" className="tracking-[.18em]">
              FRAME
            </span>
            <span className="ms-2 hidden text-[.5625rem] font-normal tracking-[.16em] text-muted-foreground xl:block">
              A WORLD OF CINEMA
            </span>
          </Link>
          <nav
            aria-label="Main navigation"
            className="order-3 flex w-full flex-wrap gap-1 lg:order-none lg:w-auto"
          >
            <NavLink to="/" end className="nav-link">
              <Compass size={16} />
              Discover
            </NavLink>
            <NavLink to="/explore" className="nav-link">
              <Search size={16} />
              Explore
            </NavLink>
            <NavLink to="/library" className="nav-link">
              <Bookmark size={16} />
              My Library
            </NavLink>
            <NavLink to="/news" className="nav-link">
              <Newspaper size={16} />
              News
            </NavLink>
            {user?.role === 'ADMIN' && (
              <NavLink to="/admin" className="nav-link">
                <LayoutDashboard size={16} />
                Admin
              </NavLink>
            )}
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            {user ? (
              <span
                translate="no"
                className="hidden max-w-36 truncate text-xs text-muted-foreground xl:block"
                title={user.email}
              >
                {user.email}
              </span>
            ) : (
              !pending && (
                <>
                  <Button variant="ghost" size="sm" asChild>
                    <Link to="/login">Sign in</Link>
                  </Button>
                  <Button size="sm" asChild>
                    <Link to="/register">Join FRAME</Link>
                  </Button>
                </>
              )
            )}
            <LanguagePicker />
            <ProfileMenu
              onSignOut={() => logout.mutate()}
              signingOut={logout.isPending}
            />
          </div>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        ref={main}
        className="shell min-h-[75vh] py-9 outline-none sm:py-12"
      >
        {pending ? (
          <Loading label="Opening FRAME…" />
        ) : error ? (
          <ErrorState error={error} retry={refresh} />
        ) : (
          <div key={scope}>
            <Suspense fallback={<Loading label="Opening page…" />}>
              <Outlet />
            </Suspense>
          </div>
        )}
      </main>
      <footer className="border-t border-border">
        <div className="shell flex flex-wrap items-center justify-between gap-4 pb-24 pt-7 text-xs sm:pb-7 sm:pe-20 text-muted-foreground">
          <span className="font-semibold tracking-[.16em]">
            <span translate="no">FRAME</span>{' '}
            <span className="ms-3 font-normal tracking-normal">
              For the love of film.
            </span>
          </span>
        </div>
      </footer>
      {!pending && !error && <Chatbot key={scope} />}
    </>
  );
}
export function RequireAuth({ admin = false }: { admin?: boolean }) {
  const { user } = useSession();
  const location = useLocation();
  if (!user)
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  if (admin && user.role !== 'ADMIN') return <Navigate to="/" replace />;
  return <Outlet />;
}
