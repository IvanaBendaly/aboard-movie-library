import { z } from 'zod';
export const roleSchema = z.enum(['MEMBER', 'ADMIN']);
// A film can have several. They are tagged from its genres and synopsis.
export const moods = [
  'Cozy',
  'Funny',
  'Feel-good',
  'Romantic',
  'Exciting',
  'Adventurous',
  'Tense',
  'Scary',
  'Dark',
  'Mysterious',
  'Moving',
  'Thought-provoking',
  'Inspiring',
  'Magical',
  'Futuristic',
  'Musical',
] as const;
export const moodSchema = z.enum(moods);
// What an admin chose: without repeats, and in the order of the list above.
export const maxMoods = 8;
const chosenMoodsSchema = z
  .array(moodSchema)
  .max(moods.length)
  .transform((chosen) => moods.filter((mood) => chosen.includes(mood)))
  .refine((chosen) => chosen.length <= maxMoods, `Choose up to ${maxMoods}`);
// English is the source language and is never translated.
export const languageSchema = z.enum(['ar', 'fr', 'es', 'de']);
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + 'T00:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'Invalid calendar date');
export const registerSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((v) => v.toLowerCase()),
    password: z.string().min(12).max(128),
    dateOfBirth: dateSchema,
  })
  .strict();
export const loginSchema = registerSchema.pick({ email: true, password: true });
export const posterUrlSchema = z
  .string()
  .url()
  .max(2048)
  // Refinements also run on malformed URLs, so this must not throw.
  .refine((v) => /^https:\/\//i.test(v), 'Use an HTTPS URL');
export const libraryStatusSchema = z.enum(['WATCHLIST', 'WATCHED']);
export const movieInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    year: z.number().int().min(1888).max(2100),
    director: z.string().trim().min(1).max(200).nullable().default(null),
    genres: z.array(z.string().trim().min(1).max(40)).min(1).max(10),
    synopsis: z.string().trim().max(5000).default(''),
    runtimeMinutes: z.number().int().min(1).max(1500).nullable().default(null),
    minimumAge: z.number().int().min(0).max(21).nullable().default(null),
    posterUrl: posterUrlSchema.nullable().default(null),
    backdropUrl: posterUrlSchema.nullable().default(null),
    artworkCredit: z.string().trim().max(1000).nullable().default(null),
    artworkSource: posterUrlSchema.nullable().default(null),
    editorialPick: z.boolean().default(false),
    watchUrl: posterUrlSchema.nullable().default(null),
    trailerUrl: posterUrlSchema.nullable().default(null),
    // Sending moods, even none, marks them as reviewed. Leave them out to have
    // them tagged automatically.
    moods: chosenMoodsSchema.optional(),
  })
  .strict();
// PATCH must not inherit create defaults: omitted fields must remain unchanged.
export const moviePatchSchema = z
  .object({
    title: movieInputSchema.shape.title.optional(),
    year: movieInputSchema.shape.year.optional(),
    director: z.string().trim().min(1).max(200).nullable().optional(),
    genres: movieInputSchema.shape.genres.optional(),
    synopsis: z.string().trim().max(5000).optional(),
    runtimeMinutes: z.number().int().min(1).max(1500).nullable().optional(),
    minimumAge: z.number().int().min(0).max(21).nullable().optional(),
    posterUrl: posterUrlSchema.nullable().optional(),
    backdropUrl: posterUrlSchema.nullable().optional(),
    artworkCredit: z.string().trim().max(1000).nullable().optional(),
    artworkSource: posterUrlSchema.nullable().optional(),
    editorialPick: z.boolean().optional(),
    watchUrl: posterUrlSchema.nullable().optional(),
    trailerUrl: posterUrlSchema.nullable().optional(),
    moods: chosenMoodsSchema.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'At least one field is required');
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export const movieQuerySchema = paginationSchema
  .extend({
    search: z.string().trim().max(200).optional(),
    genre: z.string().trim().max(40).optional(),
    collection: z.literal('editors-picks').optional(),
    year: z.coerce.number().int().min(1888).max(2100).optional(),
    // Comma-separated. Films must match every mood.
    moods: z
      .string()
      .transform((v) => v.split(','))
      .pipe(z.array(moodSchema).max(moods.length))
      .optional(),
    // "relevance" searches by meaning as well as by title and director.
    sort: z.enum(['title', 'year', 'createdAt', 'relevance']).default('title'),
    order: z.enum(['asc', 'desc']).default('asc'),
  })
  .strict();
export const idSchema = z.string().uuid();
export const watchlistInputSchema = z.object({ movieId: idSchema }).strict();
export const watchlistPatchSchema = z
  .object({ status: libraryStatusSchema })
  .strict();
export const watchlistQuerySchema = paginationSchema
  .extend({ status: libraryStatusSchema.optional() })
  .strict();
export const userSchema = z.object({
  id: idSchema,
  email: z.string().email(),
  role: roleSchema,
  dateOfBirth: dateSchema,
});
export const movieSchema = movieInputSchema.extend({
  id: idSchema,
  moods: z.array(moodSchema),
  // For admins only. Null means the moods were tagged automatically.
  moodsReviewedAt: z.string().datetime().nullable().optional(),
  keywords: z.array(z.string()),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export const movieListSchema = z.object({
  data: z.array(movieSchema),
  // What a search by meaning understood from the request.
  understood: z.array(z.string()).optional(),
  pagination: z.object({
    page: z.number(),
    pageSize: z.number(),
    total: z.number(),
    totalPages: z.number(),
  }),
});
export const authResponseSchema = z.object({ user: userSchema });
export const watchlistEntrySchema = z.object({
  movie: movieSchema,
  addedAt: z.string().datetime(),
  status: libraryStatusSchema,
});
export const watchlistMembershipSchema = z.object({
  status: libraryStatusSchema.nullable(),
});
export const watchlistResponseSchema = z.object({
  data: z.array(watchlistEntrySchema),
  pagination: z.object({
    page: z.number(),
    pageSize: z.number(),
    total: z.number(),
    totalPages: z.number(),
  }),
});
// AI features. Films in these responses are full catalog records that the API
// has already checked against the viewer's age.
export const aiStatusSchema = z.object({ enabled: z.boolean() });
export const newsItemSchema = z.object({
  title: z.string(),
  url: posterUrlSchema,
  publisher: z.string(),
  publishedAt: z.string().datetime(),
  movie: z.object({ id: idSchema, title: z.string() }),
});
export const newsQuerySchema = z
  .object({ movieId: idSchema.optional() })
  .strict();
export const newsResponseSchema = z.object({ data: z.array(newsItemSchema) });
export const chatInputSchema = z
  .object({
    messages: z
      .array(
        z
          .object({
            role: z.enum(['user', 'assistant']),
            content: z.string().trim().min(1).max(2000),
          })
          .strict(),
      )
      .min(1)
      .max(12),
  })
  .strict()
  .refine((v) => v.messages.at(-1)?.role === 'user', 'End with a question')
  .refine((v) => v.messages[0]?.role === 'user', 'Start with a question');
export const chatResponseSchema = z.object({
  reply: z.string(),
  // "catalog" means matched by title, genre and mood, without AI.
  source: z.enum(['ai', 'catalog']),
  movies: z.array(movieSchema),
  // Why each film matched, by its id. Free mode only.
  reasons: z.record(z.string(), z.string()).optional(),
  sources: z.array(newsItemSchema),
});
export const recommendationInputSchema = z.discriminatedUnion('basis', [
  z
    .object({
      basis: z.literal('mood'),
      moods: z.array(moodSchema).max(moods.length).default([]),
      mood: z.string().trim().min(2).max(200).optional(),
    })
    .strict()
    .refine((v) => v.mood || v.moods.length, 'Choose or describe a mood'),
  z.object({ basis: z.literal('library') }).strict(),
]);
export const recommendationsResponseSchema = z.object({
  // "catalog" means matched by genre, director and wording, without AI.
  source: z.enum(['ai', 'catalog']),
  data: z.array(z.object({ movie: movieSchema, reason: z.string() })),
  // The moods used, including any recognized in the person's own words.
  moods: z.array(moodSchema).optional(),
});
export const translateInputSchema = z
  .object({
    language: languageSchema,
    texts: z
      .array(z.string().trim().min(1).max(5000))
      .min(1)
      .max(40)
      .refine(
        (texts) => texts.join('').length <= 15_000,
        'Send less text at a time',
      ),
  })
  .strict();
// Not ready while the language is still downloading; ask again shortly.
export const translateResponseSchema = z.object({
  ready: z.boolean(),
  texts: z.array(z.string()),
});
export const summaryInputSchema = z.object({ spoilers: z.boolean() }).strict();
export const summaryResponseSchema = z.object({
  summary: z.string(),
  spoilers: z.boolean(),
  source: z.enum(['ai', 'catalog']),
  references: z.array(z.object({ title: z.string(), url: posterUrlSchema })),
});
export const metadataInputSchema = z
  .object({
    title: movieInputSchema.shape.title,
    year: movieInputSchema.shape.year.nullable().default(null),
    movieId: idSchema.nullable().default(null),
  })
  .strict();
export const metadataResponseSchema = z.object({
  suggestion: z
    .object({
      year: z.number().nullable(),
      director: z.string().nullable(),
      runtimeMinutes: z.number().nullable(),
      genres: z.array(z.string()),
      synopsis: z.string().nullable(),
      reference: z.object({ title: z.string(), url: posterUrlSchema }),
    })
    .nullable(),
  duplicates: z.array(movieSchema),
});
// Mood suggestions for a film as it is in the form, saved or not.
export const moodSuggestionInputSchema = z
  .object({
    genres: movieInputSchema.shape.genres,
    synopsis: z.string().trim().min(1).max(5000),
  })
  .strict();
export const moodSuggestionResponseSchema = z.object({
  moods: z.array(moodSchema),
});
export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
    details: z.unknown().optional(),
  }),
});
export type Mood = z.infer<typeof moodSchema>;
export type Language = z.infer<typeof languageSchema>;
export type MovieInput = z.infer<typeof movieInputSchema>;
export type MoviePatch = z.infer<typeof moviePatchSchema>;
export type MovieQuery = z.infer<typeof movieQuerySchema>;
export type User = z.infer<typeof userSchema>;
export type Movie = z.infer<typeof movieSchema>;
export type NewsItem = z.infer<typeof newsItemSchema>;
export type ChatInput = z.infer<typeof chatInputSchema>;
export type ChatResponse = z.infer<typeof chatResponseSchema>;
export type RecommendationInput = z.input<typeof recommendationInputSchema>;
export type Recommendations = z.infer<typeof recommendationsResponseSchema>;
export type Summary = z.infer<typeof summaryResponseSchema>;
export type MoodSuggestionInput = z.infer<typeof moodSuggestionInputSchema>;
export type MetadataInput = z.infer<typeof metadataInputSchema>;
export type MetadataResponse = z.infer<typeof metadataResponseSchema>;
