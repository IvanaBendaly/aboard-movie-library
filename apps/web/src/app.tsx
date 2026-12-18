import { Routes, Route, Link } from 'react-router-dom';
import { Layout, RequireAuth } from './components/layout';
import { lazy } from 'react';
const Discover = lazy(() =>
  import('./pages/discover').then((m) => ({ default: m.Discover })),
);
const Explore = lazy(() =>
  import('./pages/explore').then((m) => ({ default: m.Explore })),
);
const News = lazy(() =>
  import('./pages/news').then((m) => ({ default: m.News })),
);
const AuthPage = lazy(() =>
  import('./pages/auth').then((m) => ({ default: m.AuthPage })),
);
const MovieDetails = lazy(() =>
  import('./pages/movie-details').then((m) => ({ default: m.MovieDetails })),
);
const Library = lazy(() =>
  import('./pages/library').then((m) => ({ default: m.Library })),
);
const Admin = lazy(() =>
  import('./pages/admin').then((m) => ({ default: m.Admin })),
);
const MovieEditor = lazy(() =>
  import('./pages/movie-editor').then((m) => ({ default: m.MovieEditor })),
);
import { EmptyState } from './components/common';
import { Button } from './components/ui/button';
export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Discover />} />
        <Route path="explore" element={<Explore />} />
        <Route path="news" element={<News />} />
        <Route path="login" element={<AuthPage key="login" />} />
        <Route path="register" element={<AuthPage key="register" register />} />
        <Route path="movies/:id" element={<MovieDetails />} />
        <Route element={<RequireAuth />}>
          <Route path="library" element={<Library />} />
        </Route>
        <Route element={<RequireAuth admin />}>
          <Route path="admin" element={<Admin />} />
          <Route path="admin/movies/new" element={<MovieEditor />} />
          <Route path="admin/movies/:id/edit" element={<MovieEditor />} />
        </Route>
        <Route
          path="*"
          element={
            <EmptyState
              title="This scene is missing"
              action={
                <Button asChild>
                  <Link to="/">Back to Discover</Link>
                </Button>
              }
            >
              There’s no page at this address.
            </EmptyState>
          }
        />
      </Route>
    </Routes>
  );
}
