import { beforeEach, describe, it, expect, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import type { Movie, User } from '@frame/contracts';
import { App } from '../app';
import { SessionProvider } from '../lib/session';
import { changeSettings } from '../lib/settings';
import { server } from './server';
// Test fixtures only. Production views always use the API.
const movie: Movie = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Test Film',
  year: 2020,
  director: 'Test Director',
  genres: ['Drama'],
  synopsis: 'A test synopsis.',
  runtimeMinutes: 100,
  minimumAge: 12,
  posterUrl: null,
  backdropUrl: null,
  artworkCredit: null,
  artworkSource: null,
  editorialPick: false,
  watchUrl: null,
  trailerUrl: null,
  moods: ['Moving'],
  keywords: ['synopsis'],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const member: User = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'member@example.com',
  role: 'MEMBER',
  dateOfBirth: '1990-01-01',
};
const headline = {
  title: 'Test Film wins a prize',
  url: 'https://example.com/news',
  publisher: 'Example News',
  publishedAt: '2026-12-01T00:00:00.000Z',
  movie: { id: movie.id, title: movie.title },
};
let currentUser: User | null;
let catalog: Movie[];
let status: 'WATCHLIST' | 'WATCHED' | null;
let lastSearch = '';
let sent: unknown;
function page<T>(data: T[]) {
  return {
    data,
    pagination: {
      page: 1,
      pageSize: 12,
      total: data.length,
      totalPages: data.length ? 1 : 0,
    },
  };
}
beforeEach(() => {
  currentUser = null;
  catalog = [movie];
  status = null;
  lastSearch = '';
  sent = undefined;
  changeSettings({
    language: 'en',
    theme: 'dark',
    previews: true,
    sound: true,
    volume: 50,
  });
  server.use(
    http.get('*/api/auth/me', () =>
      currentUser
        ? HttpResponse.json({ user: currentUser })
        : new HttpResponse(null, { status: 401 }),
    ),
    http.post('*/api/auth/login', async ({ request }) => {
      sent = await request.json();
      currentUser = member;
      return HttpResponse.json({ user: member });
    }),
    http.post('*/api/auth/register', async ({ request }) => {
      sent = await request.json();
      currentUser = member;
      return HttpResponse.json({ user: member }, { status: 201 });
    }),
    http.post('*/api/auth/logout', () => {
      currentUser = null;
      catalog = [];
      return new HttpResponse(null, { status: 204 });
    }),
    http.get('*/api/ai/status', () => HttpResponse.json({ enabled: true })),
    http.get('*/api/news', () => HttpResponse.json({ data: [] })),
    http.get('*/api/movies/:id/similar', () =>
      HttpResponse.json({ source: 'catalog', data: [] }),
    ),
    http.get('*/api/movies', ({ request }) => {
      const url = new URL(request.url);
      if (url.searchParams.has('collection'))
        return HttpResponse.json(page(catalog.filter((m) => m.editorialPick)));
      lastSearch = url.search;
      const genre = url.searchParams.get('genre');
      return HttpResponse.json(
        page(catalog.filter((m) => !genre || m.genres.includes(genre))),
      );
    }),
    http.get('*/api/movies/:id', () => HttpResponse.json(movie)),
    http.patch('*/api/movies/:id', async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ ...movie, ...(sent as object) });
    }),
    http.post('*/api/movies', async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json(
        { ...movie, ...(sent as object) },
        { status: 201 },
      );
    }),
    http.delete('*/api/movies/:id', () => {
      catalog = [];
      return new HttpResponse(null, { status: 204 });
    }),
    http.get('*/api/watchlist', ({ request }) => {
      const filter = new URL(request.url).searchParams.get('status');
      return HttpResponse.json(
        page(
          status && (!filter || filter === status)
            ? [{ movie, status, addedAt: movie.createdAt }]
            : [],
        ),
      );
    }),
    http.get('*/api/watchlist/:id', () => HttpResponse.json({ status })),
    http.post('*/api/watchlist', () => {
      status = 'WATCHLIST';
      return new HttpResponse(null, { status: 204 });
    }),
    http.patch('*/api/watchlist/:id', async ({ request }) => {
      const body = (await request.json()) as {
        status: 'WATCHED' | 'WATCHLIST';
      };
      status = body.status;
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete('*/api/watchlist/:id', () => {
      status = null;
      return new HttpResponse(null, { status: 204 });
    }),
  );
});
const signOut = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    await screen.findByRole('button', { name: 'Open profile and settings' }),
  );
  await user.click(screen.getByRole('button', { name: 'Sign out' }));
};
// Discover repeats movies across shelves; scope queries to one section.
const section = async (name: string) =>
  within(await screen.findByRole('region', { name }));
function open(path = '/') {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
describe('frontend API flows', () => {
  it('requests the next catalog page while keeping search criteria', async () => {
    server.use(
      http.get('*/api/movies', ({ request }) => {
        const params = new URL(request.url).searchParams;
        lastSearch = params.toString();
        return HttpResponse.json({
          data: [movie],
          pagination: {
            page: Number(params.get('page') ?? 1),
            pageSize: 12,
            total: 24,
            totalPages: 2,
          },
        });
      }),
    );
    const user = open('/?search=Test&pageSize=12');
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() => expect(lastSearch).toContain('page=2'));
    expect(lastSearch).toContain('search=Test');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });
  it('creates a movie with an unclassified default', async () => {
    currentUser = { ...member, role: 'ADMIN' };
    const user = open('/admin/movies/new');
    await user.type(await screen.findByLabelText('Title *'), 'New Film');
    await user.type(screen.getByLabelText('Release year *'), '2024');
    await user.type(screen.getByLabelText(/^Genres/), 'Drama, Comedy');
    await user.click(screen.getByRole('button', { name: 'Create movie' }));
    await waitFor(() =>
      expect(sent).toMatchObject({
        title: 'New Film',
        year: 2024,
        genres: ['Drama', 'Comedy'],
        minimumAge: null,
        posterUrl: null,
        editorialPick: false,
      }),
    );
  });
  it('rejects insecure artwork and submits discovery metadata', async () => {
    currentUser = { ...member, role: 'ADMIN' };
    const user = open(`/admin/movies/${movie.id}/edit`);
    const backdrop = await screen.findByLabelText(/^Backdrop image URL/);
    await user.type(backdrop, 'http://example.com/backdrop.jpg');
    await user.click(screen.getByLabelText('Feature in suggestions'));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Use an HTTPS URL')).toBeVisible();
    expect(sent).toBeUndefined();
    await user.clear(backdrop);
    await user.type(backdrop, 'https://example.com/backdrop.jpg');
    await user.type(screen.getByLabelText('Artwork credit'), 'Test Artist');
    await user.type(
      screen.getByLabelText(/^Full movie URL/),
      'https://example.com/film.webm',
    );
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(sent).toMatchObject({
        backdropUrl: 'https://example.com/backdrop.jpg',
        artworkCredit: 'Test Artist',
        artworkSource: null,
        editorialPick: true,
        watchUrl: 'https://example.com/film.webm',
        trailerUrl: null,
      }),
    );
  });
  it('explores movies and sends server search/filter/sort criteria', async () => {
    const user = open('/explore');
    const collection = await section('Full collection');
    expect(
      await collection.findByRole('heading', { name: 'Test Film' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Admin' }),
    ).not.toBeInTheDocument();
    await user.type(
      screen.getByRole('searchbox', { name: 'Search movies' }),
      'Ocean',
    );
    await user.selectOptions(screen.getByLabelText('Genre'), 'Drama');
    await user.selectOptions(screen.getByLabelText('Sort by'), 'year');
    await user.selectOptions(screen.getByLabelText('Order'), 'desc');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(lastSearch).toContain('search=Ocean'));
    expect(lastSearch).toContain('genre=Drama');
    expect(lastSearch).toContain('sort=year');
    expect(lastSearch).toContain('order=desc');
  });
  it('features a picked movie and lists picks above the collection', async () => {
    const pick: Movie = {
      ...movie,
      id: '33333333-3333-4333-8333-333333333333',
      title: 'Picked Film',
      synopsis: 'A picked synopsis.',
      backdropUrl: 'https://example.com/backdrop.jpg',
      editorialPick: true,
    };
    catalog = [movie, pick];
    const user = open();
    const hero = await section('Featured');
    expect(hero.getByRole('heading', { name: 'Picked Film' })).toBeVisible();
    expect(hero.getByText('A picked synopsis.')).toBeVisible();
    expect(hero.getByRole('link', { name: 'Explore movie' })).toHaveAttribute(
      'href',
      `/movies/${pick.id}`,
    );
    const picks = await section('Suggestions');
    expect(picks.queryByText('Test Film')).not.toBeInTheDocument();
    const recent = await section('Recently added');
    expect(
      await recent.findByRole('heading', { name: 'Test Film' }),
    ).toBeVisible();
    await user.click(
      screen.getByRole('link', { name: 'View all suggestions' }),
    );
    const collection = await section('Full collection');
    expect(
      await collection.findByRole('heading', { name: 'Picked Film' }),
    ).toBeVisible();
    expect(collection.queryByText('Test Film')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Featured' }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('Suggestions only')).toBeChecked();
  });
  it('moves between featured films and plays the one being hovered', async () => {
    const pick = (id: string, title: string, video: string): Movie => ({
      ...movie,
      id: `33333333-3333-4333-8333-33333333333${id}`,
      title,
      editorialPick: true,
      backdropUrl: 'https://example.com/backdrop.jpg',
      trailerUrl: `https://www.youtube.com/watch?v=${video}`,
    });
    catalog = [
      pick('1', 'First', 'aaaaaaaaaaa'),
      pick('2', 'Second', 'bbbbbbbbbbb'),
    ];
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const user = open();
    const hero = await section('Featured');
    const shown = () =>
      hero.getByRole('heading', { level: 2 }).textContent as string;
    const before = shown();
    await user.click(hero.getByRole('button', { name: 'Next featured film' }));
    const after = shown();
    expect([before, after].sort()).toEqual(['First', 'Second']);
    await user.click(
      hero.getByRole('button', { name: 'Previous featured film' }),
    );
    expect(shown()).toBe(before);
    await user.unhover(hero.getByRole('heading', { level: 2 }));
    await user.hover(hero.getByRole('heading', { level: 2 }));
    expect(await hero.findByTitle(`${before} preview`)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
  it('refreshes the genre shelf without leaving Discover', async () => {
    const user = open();
    const shelf = await section('Explore by genre');
    expect(await shelf.findByText(/No Sci-Fi movies/)).toBeVisible();
    await user.click(shelf.getByRole('button', { name: /^Drama/ }));
    expect(
      await shelf.findByRole('heading', { name: 'Test Film' }),
    ).toBeVisible();
    expect(shelf.getByRole('button', { name: /^Drama/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(shelf.getByRole('link', { name: 'View all' })).toHaveAttribute(
      'href',
      '/explore?genre=Drama',
    );
    expect(screen.getByRole('region', { name: 'Featured' })).toBeVisible();
  });
  it('credits artwork on movie details', async () => {
    server.use(
      http.get('*/api/movies/:id', () =>
        HttpResponse.json({
          ...movie,
          artworkCredit: 'Test Artist, public domain',
          artworkSource: 'https://example.com/source',
        }),
      ),
    );
    open(`/movies/${movie.id}`);
    expect(await screen.findByText(/Test Artist, public domain/)).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Artwork source' }),
    ).toHaveAttribute('href', 'https://example.com/source');
  });
  it('plays video files and loads YouTube only when asked', async () => {
    server.use(
      http.get('*/api/movies/:id', () =>
        HttpResponse.json({
          ...movie,
          watchUrl: 'https://example.com/film.webm',
          trailerUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
        }),
      ),
    );
    const user = open(`/movies/${movie.id}`);
    expect(
      await screen.findByLabelText('Test Film, full film'),
    ).toHaveAttribute('src', 'https://example.com/film.webm');
    const trailer = await section('Trailer');
    expect(trailer.queryByTitle('Test Film trailer')).not.toBeInTheDocument();
    await user.click(
      trailer.getByRole('button', { name: 'Play Test Film trailer' }),
    );
    expect(trailer.getByTitle('Test Film trailer')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1',
    );
  });
  it('requires sign-in for library and preserves return route', async () => {
    const user = open('/library');
    expect(
      await screen.findByRole('heading', { name: 'Welcome back' }),
    ).toBeVisible();
    await user.type(screen.getByLabelText('Email'), 'member@example.com');
    await user.type(screen.getByLabelText('Password'), 'long test password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'My Library' })).toBeVisible(),
    );
    expect(sent).toEqual({
      email: 'member@example.com',
      password: 'long test password',
    });
  });
  it('validates registration and submits date of birth without a role', async () => {
    const user = open('/register');
    await screen.findByRole('heading', { name: 'Make yourself at home' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText(/Invalid email/)).toBeVisible();
    await user.type(screen.getByLabelText('Email'), 'member@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'long test password');
    await user.type(screen.getByLabelText(/^Date of birth/), '1990-01-01');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'My Library' })).toBeVisible(),
    );
    expect(sent).toEqual({
      email: 'member@example.com',
      password: 'long test password',
      dateOfBirth: '1990-01-01',
    });
  });
  it('saves a film, marks watched, and removes it', async () => {
    currentUser = member;
    const user = open(`/movies/${movie.id}`);
    await user.click(
      await screen.findByRole('button', { name: 'Add to watchlist' }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Mark watched' }),
    );
    await screen.findByRole('button', { name: 'Move to watchlist' });
    expect(status).toBe('WATCHED');
    await user.click(
      screen.getByRole('button', { name: 'Remove from library' }),
    );
    await screen.findByRole('button', { name: 'Add to watchlist' });
    expect(status).toBeNull();
  });
  it('filters a personal library by watched status', async () => {
    currentUser = member;
    status = 'WATCHLIST';
    const user = open('/library');
    await screen.findByRole('heading', { name: 'Test Film' });
    await user.click(screen.getByRole('button', { name: 'Watched' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Your watched collection starts here',
      }),
    ).toBeVisible();
  });
  it('keeps member accounts out of admin routes', async () => {
    currentUser = member;
    open('/admin/movies/new');
    expect(
      await screen.findByRole('heading', {
        name: /Your next favorite film/,
      }),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Add a movie' }),
    ).not.toBeInTheDocument();
  });
  it('edits actual movie metadata with numeric classification', async () => {
    currentUser = { ...member, role: 'ADMIN' };
    const user = open(`/admin/movies/${movie.id}/edit`);
    const title = await screen.findByLabelText('Title *');
    await user.clear(title);
    await user.type(title, 'Updated Film');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(sent).toMatchObject({
        title: 'Updated Film',
        year: 2020,
        minimumAge: 12,
        posterUrl: null,
        runtimeMinutes: 100,
      }),
    );
  });
  it('shows a small cover beside each film in the admin list', async () => {
    currentUser = { ...member, role: 'ADMIN' };
    catalog = [
      {
        ...movie,
        backdropUrl: 'https://i.ytimg.com/vi/abcdefghijk/maxres2.jpg',
      },
    ];
    open('/admin');
    const row = await screen.findByRole('rowheader', { name: /Test Film/ });
    expect(row.querySelector('img')).toHaveAttribute(
      'src',
      'https://i.ytimg.com/vi/abcdefghijk/mq2.jpg',
    );
  });
  it('requires confirmation before catalog deletion', async () => {
    currentUser = { ...member, role: 'ADMIN' };
    const user = open('/admin');
    await user.click(
      await screen.findByRole('button', { name: 'Delete Test Film' }),
    );
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(catalog).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Delete movie' }));
    expect(
      await screen.findByRole('heading', {
        name: 'No matching catalog records',
      }),
    ).toBeVisible();
    expect(catalog).toHaveLength(0);
  });
  it('does not reveal details for unavailable movies', async () => {
    server.use(
      http.get('*/api/movies/:id', () =>
        HttpResponse.json(
          { error: { message: 'Movie not found' } },
          { status: 404 },
        ),
      ),
    );
    open(`/movies/${movie.id}`);
    expect(
      await screen.findByRole('heading', {
        name: 'This movie isn’t available',
      }),
    ).toBeVisible();
    expect(screen.queryByText('A test synopsis.')).not.toBeInTheDocument();
  });
  it('clears eligible catalog content after logout', async () => {
    currentUser = member;
    const user = open('/explore');
    const collection = await section('Full collection');
    await collection.findByRole('heading', { name: 'Test Film' });
    await signOut(user);
    await screen.findByRole('heading', { name: 'No movies to show yet' });
    expect(
      screen.queryByRole('heading', { name: 'Test Film' }),
    ).not.toBeInTheDocument();
  });
  it('chats, shows linked films and recovers from an outage', async () => {
    let down = true;
    server.use(
      http.post('*/api/ai/chat', async ({ request }) => {
        sent = await request.json();
        if (down)
          return HttpResponse.json(
            { error: { message: 'AI isn’t available right now.' } },
            { status: 503 },
          );
        return HttpResponse.json({
          reply: 'Try this one.',
          source: 'ai',
          movies: [movie],
          sources: [headline],
        });
      }),
    );
    const user = open('/register');
    await user.click(
      await screen.findByRole('button', { name: 'Open film assistant' }),
    );
    await user.type(screen.getByLabelText('Your message'), 'A drama?');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'AI isn’t available right now.',
    );
    down = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Try this one.')).toBeVisible();
    expect(
      screen.getByRole('link', { name: /Test Film wins/ }),
    ).toHaveAttribute('href', headline.url);
    expect(sent).toEqual({ messages: [{ role: 'user', content: 'A drama?' }] });
    // Closing keeps the conversation, and so does opening a suggested film.
    await user.keyboard('{Escape}');
    expect(screen.getByText('Try this one.')).not.toBeVisible();
    const launcher = screen.getByRole('button', {
      name: 'Open film assistant',
    });
    expect(launcher).toHaveFocus();
    await user.click(launcher);
    await user.click(screen.getByRole('link', { name: /^Test Film ?2020/ }));
    expect(
      await screen.findByRole('heading', { name: 'Test Film', level: 1 }),
    ).toBeVisible();
    expect(screen.getByText('Try this one.')).toBeVisible();
  });
  it('clears the conversation when the account changes', async () => {
    currentUser = member;
    server.use(
      http.post('*/api/ai/chat', () =>
        HttpResponse.json({
          reply: 'For adults only.',
          source: 'catalog',
          movies: [movie],
          sources: [],
        }),
      ),
    );
    const user = open();
    await user.click(
      await screen.findByRole('button', { name: 'Open film assistant' }),
    );
    await user.click(
      screen.getByRole('button', { name: 'Find me an adventure' }),
    );
    expect(await screen.findByText('For adults only.')).toBeVisible();
    await signOut(user);
    await waitFor(() =>
      expect(screen.queryByText('For adults only.')).not.toBeInTheDocument(),
    );
  });
  it('previews a trailer only while the pointer rests on a card', async () => {
    catalog = [
      { ...movie, trailerUrl: 'https://www.youtube.com/watch?v=abcdefghijk' },
    ];
    let allowed = false;
    vi.stubGlobal('matchMedia', () => ({ matches: allowed }));
    const user = open('/?search=Test');
    const title = await screen.findByRole('heading', { name: 'Test Film' });
    await user.hover(title);
    await new Promise((done) => setTimeout(done, 700));
    expect(screen.queryByTitle('Test Film preview')).not.toBeInTheDocument();
    await user.unhover(title);
    allowed = true;
    await user.hover(title);
    expect(screen.queryByTitle('Test Film preview')).not.toBeInTheDocument();
    expect(await screen.findByTitle('Test Film preview')).toHaveAttribute(
      'src',
      expect.stringContaining('/embed/abcdefghijk?autoplay=1&mute=1'),
    );
    // A little of the description, also over the picture.
    expect(screen.getByText('A test synopsis.')).toBeInTheDocument();
    await user.unhover(title);
    expect(screen.queryByTitle('Test Film preview')).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });
  it('loads, plays a clip, then shows pictures', async () => {
    catalog = [
      { ...movie, trailerUrl: 'https://www.youtube.com/watch?v=abcdefghijk' },
    ];
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const user = open('/?search=Test');
    const title = await screen.findByRole('heading', { name: 'Test Film' });
    const stage = () =>
      document.querySelector<HTMLElement>('.movie-preview')?.dataset.stage;
    await user.hover(title);
    const frame = (await screen.findByTitle(
      'Test Film preview',
    )) as HTMLIFrameElement;
    const tell = (data: object) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://www.youtube-nocookie.com',
          source: frame.contentWindow,
          data: JSON.stringify(data),
        }),
      );
    expect(stage()).toBe('loading');
    expect(document.querySelector('.preview-loading')).toBeInTheDocument();
    const send = vi.spyOn(frame.contentWindow!, 'postMessage');
    vi.useFakeTimers();
    act(() => void tell({ info: { playerState: 1 } }));
    act(() => void vi.advanceTimersByTime(3000));
    expect(stage()).toBe('clip');
    expect(document.querySelector('.preview-loading')).toBeNull();
    expect(send).toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(15_000));
    vi.useRealTimers();
    expect(stage()).toBe('pictures');
    expect(screen.queryByTitle('Test Film preview')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.movie-preview img')).toHaveLength(3);
    vi.unstubAllGlobals();
  });
  it('mutes every preview at once and remembers it', async () => {
    catalog = ['1', '2'].map((id) => ({
      ...movie,
      id: `33333333-3333-4333-8333-33333333333${id}`,
      title: `Film ${id}`,
      trailerUrl: `https://example.com/${id}.mp4`,
    }));
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const activation = { hasBeenActive: false };
    Object.defineProperty(navigator, 'userActivation', {
      configurable: true,
      value: activation,
    });
    const video = () => document.querySelector<HTMLVideoElement>('video')!;
    const user = open('/?search=Test');
    const first = await screen.findByRole('heading', { name: 'Film 1' });
    await user.hover(first);
    // Browsers allow no sound before the first click.
    const on = await screen.findByRole('button', {
      name: 'Turn on preview sound',
    });
    expect(video().muted).toBe(true);
    activation.hasBeenActive = true;
    // Plain clicks: the simulated pointer would leave the card first.
    fireEvent.click(on);
    expect(video().muted).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Mute all previews' }));
    expect(video().muted).toBe(true);
    await user.hover(screen.getByRole('heading', { name: 'Film 2' }));
    await waitFor(() => expect(video().src).toContain('2.mp4'));
    expect(video().muted).toBe(true);
    expect(localStorage.getItem('frame-settings')).toContain('"sound":false');
    // Moving the slider turns the sound on at that level; zero mutes.
    const slide = (value: number) =>
      fireEvent.change(screen.getByRole('slider', { name: 'Preview volume' }), {
        target: { value },
      });
    slide(20);
    expect(video().muted).toBe(false);
    expect(video().volume).toBe(0.2);
    slide(0);
    expect(video().muted).toBe(true);
    fireEvent.click(
      screen.getByRole('button', { name: 'Turn on preview sound' }),
    );
    expect(video().volume).toBe(0.2);
    expect(localStorage.getItem('frame-settings')).toContain('"volume":20');
    Reflect.deleteProperty(navigator, 'userActivation');
    vi.unstubAllGlobals();
  });
  it('offers a free assistant when AI is turned off', async () => {
    server.use(
      http.get('*/api/ai/status', () => HttpResponse.json({ enabled: false })),
      http.post('*/api/ai/chat', () =>
        HttpResponse.json({
          reply: 'Matched for you.',
          source: 'catalog',
          movies: [movie],
          reasons: { [movie.id]: 'Comedy · 85 min' },
          sources: [],
        }),
      ),
    );
    const user = open('/register');
    await user.click(
      await screen.findByRole('button', { name: 'Open film assistant' }),
    );
    expect(
      await screen.findByText(/Free mode: a small open-source/),
    ).toBeVisible();
    expect(screen.queryByText(/Anthropic/)).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Find me an adventure' }),
    );
    expect(await screen.findByText('Matched for you.')).toBeVisible();
    expect(screen.getByText('Comedy · 85 min')).toBeVisible();
    expect(
      screen.getByRole('link', { name: /^Test Film ?2020/ }),
    ).toBeVisible();
  });
  it('combines moods with ones recognized in the person’s words', async () => {
    server.use(
      http.post('*/api/ai/recommendations', async ({ request }) => {
        sent = await request.json();
        const { moods = [], mood } = sent as {
          moods?: string[];
          mood?: string;
        };
        return HttpResponse.json({
          source: 'catalog',
          moods: mood ? [...moods, 'Scary'] : moods,
          data: [{ movie, reason: 'Moving · Dark' }],
        });
      }),
    );
    const user = open();
    const panel = await section('Tell us your mood');
    await user.click(panel.getByRole('button', { name: 'Moving' }));
    await waitFor(() =>
      expect(sent).toEqual({ basis: 'mood', moods: ['Moving'] }),
    );
    await user.click(panel.getByRole('button', { name: 'Dark' }));
    await waitFor(() =>
      expect(sent).toEqual({ basis: 'mood', moods: ['Moving', 'Dark'] }),
    );
    expect(await panel.findByText('Moving · Dark')).toBeVisible();
    expect(panel.getByText(/without paid AI/)).toBeVisible();
    await user.type(panel.getByLabelText('Your mood'), 'ghosts');
    await user.click(panel.getByRole('button', { name: 'Suggest films' }));
    expect(
      await panel.findByRole('button', { name: 'Scary', pressed: true }),
    ).toBeVisible();
    expect(sent).toMatchObject({ moods: ['Moving', 'Dark'], mood: 'ghosts' });
    expect(
      panel.getByRole('link', { name: 'See every match' }),
    ).toHaveAttribute('href', '/explore?moods=Moving%2CDark%2CScary');
  });
  it('searches by meaning and hands the question to the assistant', async () => {
    server.use(
      http.get('*/api/movies', ({ request }) => {
        lastSearch = new URL(request.url).search;
        return HttpResponse.json({ ...page([movie]), understood: ['Moving'] });
      }),
      http.post('*/api/ai/chat', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({
          reply: 'Here you go.',
          source: 'catalog',
          movies: [],
          sources: [],
        });
      }),
    );
    const user = open('/explore');
    await user.type(
      await screen.findByRole('searchbox', { name: 'Search movies' }),
      'a sad story',
    );
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(lastSearch).toContain('sort=relevance'));
    expect(await screen.findByText('Looking for')).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Ask the film assistant' }),
    );
    expect(await screen.findByText('Here you go.')).toBeVisible();
    expect(sent).toEqual({
      messages: [{ role: 'user', content: 'a sad story' }],
    });
    await user.click(
      within(screen.getByRole('group', { name: 'Moods' })).getByRole('button', {
        name: 'Moving',
      }),
    );
    await waitFor(() => expect(lastSearch).toContain('moods=Moving'));
    expect(lastSearch).toContain('search=a');
  });
  it('lists news on its own page', async () => {
    server.use(
      http.get('*/api/news', () => HttpResponse.json({ data: [headline] })),
    );
    const user = open();
    await section('Recently added');
    expect(screen.queryByText(/Test Film wins/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'News' }));
    expect(await screen.findByText(/Test Film wins/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Test Film' })).toHaveAttribute(
      'href',
      `/movies/${movie.id}`,
    );
  });
  it('shows a different picture on a film’s own page', async () => {
    const still = 'https://example.com/cover.jpg';
    catalog = [
      {
        ...movie,
        backdropUrl: still,
        trailerUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
      },
    ];
    server.use(
      http.get('*/api/movies/:id', () => HttpResponse.json(catalog[0])),
    );
    const user = open('/explore');
    const title = await screen.findByRole('heading', { name: 'Test Film' });
    const card = title.closest('a')!;
    expect(card.querySelector('img')).toHaveAttribute('src', still);
    await user.click(title);
    const scene = await screen.findByAltText('A scene from Test Film');
    expect(scene).toHaveAttribute(
      'src',
      'https://i.ytimg.com/vi/abcdefghijk/maxres2.jpg',
    );
    // If YouTube has no such picture, the cover is better than nothing.
    fireEvent.error(scene);
    expect(
      screen.queryByAltText('A scene from Test Film'),
    ).not.toBeInTheDocument();
  });
  it('remembers display settings and respects them', async () => {
    catalog = [
      { ...movie, trailerUrl: 'https://www.youtube.com/watch?v=abcdefghijk' },
    ];
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const user = open('/explore');
    await user.click(
      await screen.findByRole('button', { name: 'Open settings' }),
    );
    await user.click(screen.getByRole('button', { name: 'Light' }));
    await user.click(screen.getByRole('button', { name: 'Larger' }));
    await user.click(screen.getByRole('switch', { name: 'High contrast' }));
    await user.click(
      screen.getByRole('switch', { name: 'Play trailers on hover' }),
    );
    expect(document.documentElement.dataset).toMatchObject({
      theme: 'light',
      text: 'larger',
      contrast: 'true',
    });
    expect(JSON.parse(localStorage.getItem('frame-settings')!)).toMatchObject({
      theme: 'light',
      previews: false,
    });
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Open settings' })).toHaveFocus();
    await user.hover(screen.getByRole('heading', { name: 'Test Film' }));
    await new Promise((done) => setTimeout(done, 400));
    expect(screen.queryByTitle('Test Film preview')).not.toBeInTheDocument();
    changeSettings({ text: 'normal', contrast: false });
    vi.unstubAllGlobals();
  });
  it('translates the page, keeps titles, and returns to English', async () => {
    const asked: string[] = [];
    server.use(
      http.post('*/api/translate', async ({ request }) => {
        const body = (await request.json()) as { texts: string[] };
        asked.push(...body.texts);
        return HttpResponse.json({
          ready: true,
          texts: body.texts.map((text) => `fr:${text}`),
        });
      }),
    );
    currentUser = member;
    const user = open('/explore');
    await screen.findByRole('heading', { name: 'Test Film' });
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Language' }),
      'Français',
    );
    expect(
      await screen.findByRole('heading', {
        name: 'fr:Explore the full collection',
      }),
    ).toBeVisible();
    expect(document.documentElement.lang).toBe('fr');
    expect(
      await screen.findByRole('searchbox', { name: 'fr:Search movies' }),
    ).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Test Film' })).toBeVisible();
    // Text that appears later is translated too.
    await user.click(
      screen.getByRole('button', { name: /Open profile and settings/ }),
    );
    expect(await screen.findByText('fr:High contrast')).toBeVisible();
    expect(asked).not.toContain('Test Film');
    expect(asked.join()).not.toContain('member@example.com');
    await user.selectOptions(
      screen.getByRole('combobox', { name: /Language/ }),
      'English',
    );
    expect(
      screen.getByRole('heading', { name: 'Explore the full collection' }),
    ).toBeVisible();
    expect(screen.queryByText(/^fr:/)).not.toBeInTheDocument();
  });
  it('stays usable in English when translation fails', async () => {
    server.use(
      http.post('*/api/translate', () =>
        HttpResponse.json({ error: { message: 'No' } }, { status: 503 }),
      ),
    );
    const user = open('/explore');
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Language' }),
      'العربية',
    );
    expect(
      await screen.findByText(/Translation isn’t available/),
    ).toBeVisible();
    expect(document.documentElement.dir).toBe('rtl');
    expect(
      screen.getByRole('heading', { name: 'Explore the full collection' }),
    ).toBeVisible();
  });
  it('asks for spoilers explicitly and cites the source', async () => {
    server.use(
      http.post('*/api/movies/:id/summary', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({
          summary: 'How it ends.',
          spoilers: true,
          source: 'ai',
          references: [
            { title: 'Test Film (Wikipedia)', url: 'https://example.com/w' },
          ],
        });
      }),
      http.get('*/api/news', () => HttpResponse.json({ data: [headline] })),
    );
    const user = open(`/movies/${movie.id}`);
    const panel = await section('Summary');
    await user.click(
      panel.getByRole('button', { name: 'Full plot, with spoilers' }),
    );
    expect(await panel.findByText('How it ends.')).toBeVisible();
    expect(panel.getByText(/Contains spoilers/)).toBeVisible();
    expect(
      panel.getByRole('link', { name: 'Source: Test Film (Wikipedia)' }),
    ).toHaveAttribute('href', 'https://example.com/w');
    expect(sent).toEqual({ spoilers: true });
    const news = await section('In the news');
    expect(news.queryByText(/Test Film wins/)).not.toBeInTheDocument();
    await user.click(news.getByRole('button', { name: /Show headlines/ }));
    expect(news.getByText(/Example News/)).toBeVisible();
  });
  it('fills the form from suggestions but saves only on submit', async () => {
    currentUser = { ...member, role: 'ADMIN' };
    let looked = false;
    server.use(
      http.post('*/api/ai/metadata', () => {
        looked = true;
        return HttpResponse.json({
          suggestion: {
            year: 2026,
            director: 'Sourced Director',
            runtimeMinutes: null,
            genres: ['Drama'],
            synopsis: null,
            reference: { title: 'New Film', url: 'https://example.com/w' },
          },
          duplicates: [movie],
        });
      }),
    );
    const user = open('/admin/movies/new');
    const panel = await section('Admin Copilot');
    await user.click(panel.getByRole('button', { name: 'Look up details' }));
    expect(looked).toBe(false);
    await user.type(screen.getByLabelText(/^Title \*/), 'New Film');
    await user.click(panel.getByRole('button', { name: 'Look up details' }));
    expect(
      await panel.findByRole('link', { name: 'Test Film (2020)' }),
    ).toBeVisible();
    await user.click(panel.getByRole('button', { name: 'Use Director' }));
    expect(screen.getByLabelText('Director')).toHaveValue('Sourced Director');
    expect(screen.getByLabelText('Release year *')).toHaveValue(null);
    expect(sent).toBeUndefined();
  });
  describe('moods in the editor', () => {
    const suggest = (...moods: string[]) =>
      http.post('*/api/ai/moods', async ({ request }) => {
        asked.push(await request.json());
        return HttpResponse.json({ moods });
      });
    let asked: unknown[];
    const edit = async () => {
      currentUser = { ...member, role: 'ADMIN' };
      const user = open(`/admin/movies/${movie.id}/edit`);
      const moods = within(await screen.findByRole('group', { name: 'Moods' }));
      return { user, moods };
    };
    const chosen = () =>
      within(screen.getByRole('group', { name: 'Choose moods' }))
        .getAllByRole('button', { pressed: true })
        .map((button) => button.textContent);
    const save = (user: ReturnType<typeof userEvent.setup>) =>
      user.click(screen.getByRole('button', { name: 'Save changes' }));
    beforeEach(() => {
      asked = [];
    });
    it('adds and removes moods by hand', async () => {
      const { user, moods } = await edit();
      expect(moods.getByText(/not reviewed yet/)).toBeVisible();
      expect(chosen()).toEqual(['Moving']);
      await user.click(moods.getByRole('button', { name: 'Moving' }));
      await user.click(moods.getByRole('button', { name: 'Dark' }));
      await save(user);
      await waitFor(() => expect(sent).toMatchObject({ moods: ['Dark'] }));
    });
    it('saves other fields without reviewing the moods', async () => {
      const { user } = await edit();
      await user.type(screen.getByLabelText('Director'), ' Jr');
      await save(user);
      await waitFor(() =>
        expect(sent).toMatchObject({ director: 'Test Director Jr' }),
      );
      expect(sent).not.toHaveProperty('moods');
    });
    it('saves a deliberate choice of no moods, and can undo it', async () => {
      const { user, moods } = await edit();
      await user.click(moods.getByRole('button', { name: 'Moving' }));
      expect(moods.getByText(/saved with no moods, as reviewed/)).toBeVisible();
      await user.click(
        moods.getByRole('button', { name: 'Undo mood changes' }),
      );
      expect(chosen()).toEqual(['Moving']);
      await user.click(moods.getByRole('button', { name: 'Moving' }));
      await save(user);
      await waitFor(() => expect(sent).toMatchObject({ moods: [] }));
    });
    it('suggests from unsaved text and keeps the current choice', async () => {
      server.use(suggest('Scary', 'Dark', 'Moving'));
      const { user, moods } = await edit();
      const text = screen.getByLabelText('Description');
      await user.clear(text);
      expect(
        moods.getByRole('button', { name: 'Suggest moods with AI' }),
      ).toBeDisabled();
      await user.type(text, 'Ghosts in the attic.');
      await user.click(
        moods.getByRole('button', { name: 'Suggest moods with AI' }),
      );
      const list = within(
        await moods.findByRole('list', { name: 'Suggested moods' }),
      );
      expect(asked).toEqual([
        { genres: ['Drama'], synopsis: 'Ghosts in the attic.' },
      ]);
      expect(chosen()).toEqual(['Moving']);
      expect(sent).toBeUndefined();
      await user.click(list.getByRole('button', { name: 'Add Scary' }));
      expect(chosen()).toEqual(['Scary', 'Moving']);
      await user.click(moods.getByRole('button', { name: 'Moving' }));
      await user.click(list.getByRole('button', { name: 'Add all' }));
      await user.click(
        within(moods.getByRole('group', { name: 'Choose moods' })).getByRole(
          'button',
          { name: 'Scary' },
        ),
      );
      await save(user);
      await waitFor(() => expect(sent).toBeDefined());
      expect((sent as Movie).moods).toEqual(['Dark', 'Moving']);
    });
    it('does not offer suggestions for text that has changed since', async () => {
      let answer = () => {};
      const ready = new Promise<void>((resolve) => (answer = resolve));
      server.use(
        http.post('*/api/ai/moods', async () => {
          await ready;
          return HttpResponse.json({ moods: ['Scary'] });
        }),
      );
      const { user, moods } = await edit();
      await user.click(
        moods.getByRole('button', { name: 'Suggest moods with AI' }),
      );
      expect(
        await moods.findByRole('button', { name: 'Suggesting moods…' }),
      ).toBeDisabled();
      // Choosing by hand still works while waiting.
      await user.click(moods.getByRole('button', { name: 'Funny' }));
      await user.type(screen.getByLabelText('Description'), ' More.');
      answer();
      expect(
        await moods.findByText(/earlier suggestions no longer apply/),
      ).toBeVisible();
      expect(
        moods.queryByRole('button', { name: 'Add Scary' }),
      ).not.toBeInTheDocument();
      expect(chosen()).toEqual(['Funny', 'Moving']);
      server.use(suggest('Dark'));
      await user.click(
        moods.getByRole('button', { name: 'Refresh suggestions' }),
      );
      expect(
        await moods.findByRole('button', { name: 'Add Dark' }),
      ).toBeVisible();
    });
    it('explains missing suggestions and stays usable', async () => {
      const reply = (status: number, message: string) =>
        http.post('*/api/ai/moods', () =>
          HttpResponse.json({ error: { message } }, { status }),
        );
      server.use(reply(503, 'Mood suggestions aren’t available.'));
      const { user, moods } = await edit();
      const ask = () =>
        user.click(moods.getByRole('button', { name: /^(Suggest|Refresh)/ }));
      await ask();
      expect(await moods.findByRole('alert')).toHaveTextContent(
        'Mood suggestions aren’t available.',
      );
      server.use(reply(500, 'Something failed.'));
      await ask();
      await waitFor(() =>
        expect(moods.getByRole('alert')).toHaveTextContent('Something failed.'),
      );
      server.use(suggest());
      await ask();
      expect(await moods.findByText(/found no clear mood/)).toBeVisible();
      await user.click(moods.getByRole('button', { name: 'Funny' }));
      await save(user);
      await waitFor(() =>
        expect(sent).toMatchObject({ moods: ['Funny', 'Moving'] }),
      );
    });
  });
  it('shows recoverable server errors', async () => {
    server.use(
      http.get('*/api/movies', () =>
        HttpResponse.json(
          { error: { message: 'Service unavailable' } },
          { status: 503 },
        ),
      ),
    );
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Service unavailable',
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  });
});
