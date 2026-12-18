/// <reference types="vite/client" />
import { z } from 'zod';
import {
  authResponseSchema,
  movieSchema,
  movieListSchema,
  watchlistResponseSchema,
  watchlistMembershipSchema,
  aiStatusSchema,
  chatResponseSchema,
  metadataResponseSchema,
  moodSuggestionResponseSchema,
  newsResponseSchema,
  recommendationsResponseSchema,
  summaryResponseSchema,
  type translateInputSchema,
  translateResponseSchema,
  type ChatInput,
  type MetadataInput,
  type MoodSuggestionInput,
  type RecommendationInput,
  type MovieInput,
  type MoviePatch,
} from '@frame/contracts';
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public requestId?: string,
  ) {
    super(message);
  }
}
export const sessionEvents = new EventTarget();
const apiBase = import.meta.env.VITE_API_URL ?? '/api';
export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError')
      throw error;
    throw new ApiError(
      0,
      'Unable to connect. Check your connection and try again.',
    );
  }
  if (!response.ok) {
    let body: { error?: { message?: string; requestId?: string } } = {};
    try {
      body = await response.json();
    } catch {
      /* Non-JSON proxy errors remain readable. */
    }
    if (response.status === 401 && !path.startsWith('/auth/'))
      sessionEvents.dispatchEvent(new Event('expired'));
    throw new ApiError(
      response.status,
      body.error?.message ?? 'The request could not be completed.',
      body.error?.requestId,
    );
  }
  return schema.parse(
    response.status === 204 ? undefined : await response.json(),
  );
}
const empty = z.undefined();
export const api = {
  me: (signal?: AbortSignal) =>
    request('/auth/me', authResponseSchema, { signal }).catch((error) => {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }),
  login: (body: unknown) =>
    request('/auth/login', authResponseSchema, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  register: (body: unknown) =>
    request('/auth/register', authResponseSchema, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  logout: () => request('/auth/logout', empty, { method: 'POST' }),
  movies: (query: string, signal?: AbortSignal) =>
    request(`/movies?${query}`, movieListSchema, { signal }),
  movie: (id: string, signal?: AbortSignal) =>
    request(`/movies/${encodeURIComponent(id)}`, movieSchema, { signal }),
  create: (body: MovieInput) =>
    request('/movies', movieSchema, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (id: string, body: MoviePatch) =>
    request(`/movies/${id}`, movieSchema, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  delete: (id: string) => request(`/movies/${id}`, empty, { method: 'DELETE' }),
  library: (query: string, signal?: AbortSignal) =>
    request(`/watchlist?${query}`, watchlistResponseSchema, { signal }),
  membership: (id: string, signal?: AbortSignal) =>
    request(`/watchlist/${id}`, watchlistMembershipSchema, { signal }),
  save: (movieId: string) =>
    request('/watchlist', empty, {
      method: 'POST',
      body: JSON.stringify({ movieId }),
    }),
  remove: (movieId: string) =>
    request(`/watchlist/${movieId}`, empty, { method: 'DELETE' }),
  aiStatus: (signal?: AbortSignal) =>
    request('/ai/status', aiStatusSchema, { signal }),
  chat: (body: ChatInput) =>
    request('/ai/chat', chatResponseSchema, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  recommend: (body: RecommendationInput) =>
    request('/ai/recommendations', recommendationsResponseSchema, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  suggestMoods: (body: MoodSuggestionInput) =>
    request('/ai/moods', moodSuggestionResponseSchema, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  metadata: (body: MetadataInput) =>
    request('/ai/metadata', metadataResponseSchema, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  translate: (body: z.infer<typeof translateInputSchema>) =>
    request('/translate', translateResponseSchema, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  summary: (movieId: string, spoilers: boolean) =>
    request(`/movies/${movieId}/summary`, summaryResponseSchema, {
      method: 'POST',
      body: JSON.stringify({ spoilers }),
    }),
  similar: (movieId: string, signal?: AbortSignal) =>
    request(`/movies/${movieId}/similar`, recommendationsResponseSchema, {
      signal,
    }),
  news: (movieId?: string, signal?: AbortSignal) =>
    request(
      `/news${movieId ? `?movieId=${movieId}` : ''}`,
      newsResponseSchema,
      {
        signal,
      },
    ),
  status: (movieId: string, status: 'WATCHLIST' | 'WATCHED') =>
    request(`/watchlist/${movieId}`, empty, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};
