# Decisions

## Architecture & trade-offs

FRAME uses a small npm-workspaces monorepo. React, Vite and TypeScript keep the browser application component-based and easy to develop locally. Express and TypeScript provide a thin Node API with familiar middleware and routing. PostgreSQL and Prisma provide relational constraints, migrations and durable queries for movies, users, sessions and watchlists. Shared TypeScript/Zod contracts keep the browser and API aligned without duplicating validation rules.

The API is organized around routes/controllers, services and repositories where the query or business rule is non-trivial. The server remains authoritative for roles, ownership and age eligibility. Public and member movie queries filter restricted or unclassified records before pagination, counts or AI processing. Admin operations are explicit and never accept a role from public input.

Authentication uses database-backed opaque sessions. Passwords are hashed with Node `scrypt`; only a digest of a random session token is stored. The browser receives an HttpOnly, SameSite cookie, and production cookies are Secure. Unsafe requests must include the configured exact Origin as an additional CSRF check. Sessions expire, rotate on login and are revoked on logout. Admin promotion is a trusted CLI operation rather than self-service registration.

Date of birth is stored as a date, not a timestamp. The API calculates age on the server and applies the movie's minimum age and review status to every catalog, detail and watchlist query. A movie without a reviewed classification fails closed. Watchlist writes derive ownership from the session, so a client cannot submit another user's ID.

The frontend uses TanStack Query for server state, React Hook Form with shared Zod schemas for forms, and React Router for screen-level navigation. The discovery page is backed by the same catalog endpoints as Explore, so featured rows, genre shelves and detail links use real database records. The UI includes loading, empty, error and restricted states, but those states do not replace server authorization.

AI is an optional module inside the API, not a separate service. Local MiniLM embeddings support semantic search, keywords and mood suggestions without a paid account. Claude is disabled by default and can provide grounded summaries, recommendations and admin assistance when explicitly configured. AI results are treated as suggestions: IDs are rechecked against the viewer's eligible catalog, and age ratings and permissions never come from a model.

For the challenge deadline, the application deliberately avoids a vector database, background-job service and microservices. Embeddings are cached in process memory, rate limiting is process-local, and the optional local models are downloaded on first use. These choices make the Docker setup understandable and runnable on one machine, but they are not a scale-out design. The recent seed is an insert-only snapshot with provenance rather than a live catalog synchronization job.

## AI usage

Codex and Claude Code were used as implementation assistants for the React screens, Express/Prisma modules, shared contracts, tests and documentation. Their output was treated as a draft: the existing repository and schema were inspected first, changes were reviewed manually, and the result was checked with TypeScript, ESLint, automated tests, browser inspection and Docker-oriented configuration.

Some generated output was rejected or rewritten. An early discovery design behaved like a search form with an empty hero, so it was changed to show real catalog-backed featured movies and collections to anonymous visitors. A generated translation glossary rendered “Trailer” as a towed trailer in some languages; that output was replaced with reviewed, context-specific glossary entries. AI-generated metadata and age classifications are never authoritative until an admin reviews and saves them.

The product AI has explicit fallbacks. The application remains usable with `AI_ENABLED=false` and with local models unavailable: ordinary search, genre matching and catalog synopses continue to work. AI responses are not stored, and prompts receive eligible catalog data rather than user DOBs, session tokens or hidden movies. Known limitations include imperfect semantic matches, small-model translation errors and in-memory limits.

## Production follow-up

The current design is appropriate for a single-instance take-home deployment. A production version would use a managed secret store, shared rate limiting, persistent model storage or a model service, scheduled backups, monitoring, email verification and account recovery. It would also use a licensed artwork source and a maintained catalog ingestion process. The public deployment still requires a real host, DNS and HTTPS verification; the repository's Docker production configuration documents that path without embedding credentials.
