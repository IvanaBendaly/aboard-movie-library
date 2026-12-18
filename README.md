# FRAME

A cinematic movie library for the Aboard engineering challenge. React, TypeScript, Vite, React Router, Tailwind CSS, shadcn/ui components, TanStack Query and React Hook Form connect to the existing Express/PostgreSQL API through shared Zod contracts. Small open-source models on the server provide mood matching, search by meaning and translation at no cost. Optional AI features use Anthropic’s Claude; the library works fully without either.

## Structure

```text
apps/api/src/             Express routes, auth, movies, watchlists, age policy
apps/api/src/ai/          Shared AI module: Claude provider, local models, moods, search,
                          translation, sources, operations
apps/api/prisma/          Schema, additive SQL migrations, 250 recent films, 220-film baseline
apps/api/tests/           Unit/HTTP perimeter and PostgreSQL integration tests
apps/api/scripts/         Trusted admin promotion and session cleanup
apps/web/src/pages/       Discover, Explore, News, auth, details, library, admin, movie editor
apps/web/src/components/  Responsive layout, cards, library actions, shadcn/ui
apps/web/src/lib/         Typed API client, session/cache, display settings, page translation
apps/web/src/test/        Frontend API-flow tests (test-only MSW fixtures)
packages/contracts/      Shared TypeScript/Zod requests and responses
deploy/Caddyfile          Static frontend, SPA routing, same-origin API proxy
compose.yaml             Local HTTP stack
compose.production.yaml  Standalone HTTPS deployment stack
docs/                    API, deployment, decisions and verification
```

## Get started

```powershell
git clone <repository-url>
cd <repository-folder>
```

Then choose one way to run it:

- **[With Docker](#start-the-whole-application-with-docker-powershell)**: the shortest. Nothing else to install, and the database is included.
- **[With Node](#develop-with-node)**: for changing the code. Pages update as you edit.

Both start with an empty database. The seed command adds the 250 films; accounts are not included, so register your own. The repository contains no passwords: each person creates their own `.env` from the example. The first start needs internet access for packages, films’ pictures and the free models, and can take several minutes on a slow connection.

On macOS or Linux use `cp` instead of `Copy-Item`; the other commands are the same.

## Start the whole application with Docker (PowerShell)

Requires Docker Engine/Desktop with Linux containers and Docker Compose v2. No host Node installation is needed for this route.

```powershell
Copy-Item .env.example .env
# Edit .env: replace POSTGRES_PASSWORD with a random URL-safe password.
docker compose up --build -d
docker compose run --rm --build tools npm run db:seed:recent
docker compose ps
```

Open **http://localhost:8080**. The frontend proxies `/api` to the private backend; Compose starts PostgreSQL, applies migrations, and waits for backend readiness. The local database is bound to loopback only. If port 5432 is occupied, set `POSTGRES_PORT=55433` in `.env`. Local HTTP deliberately uses development cookie settings; the separate production configuration uses secure HTTPS cookies.

`db:seed:recent` adds 250 films released in 2025 and 2026 (205 of them from 2026), with synopses, published age ratings, 214 official trailers and 214 stills. Visitors see the 21 all-ages films; signed-in accounts see those their age allows. The `--build` flag matters after updating the code: `docker compose up --build` does not rebuild the `tools` image. The PostgreSQL database must use UTF-8 encoding (the Docker one does; a Windows install may default to a regional encoding).

To manage the catalog, register through the UI, then promote your account using the trusted CLI:

```powershell
docker compose run --rm --build tools npm run admin:promote -w @frame/api -- your-email@example.com
```

Promotion revokes existing sessions. Sign in again, open Admin, and review movie classifications. `0` means all ages; blank means restricted until reviewed. No account can self-assign an admin role. Seeds preserve admin edits and never invent ratings, artwork, directors or runtimes. `npm run db:seed` adds an optional older baseline of 220 films from 2020; these have no age rating, so only admins see them until classified. Missing artwork has an explicit visual fallback; admins can add verified HTTPS poster URLs.

Both Compose stacks were built and smoke-tested locally on an earlier version, including the production file over HTTPS on `localhost`; the current version has not completed a Docker build yet (see [verification](docs/VERIFICATION.md)). **No hosted deployment has been performed.** See [deployment instructions](docs/DEPLOYMENT.md) for environment variables and the portable HTTPS setup.

## AI features

### Free open-source models

These run inside the API process. They need no account, and no text leaves your server.

| Feature                                 | Model                                                                                                        | License                                                                                             |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Moods, keywords, search, free assistant | [paraphrase-multilingual-MiniLM-L12-v2](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2) | Apache 2.0                                                                                          |
| Arabic, French, Spanish and German      | [OPUS-MT](https://huggingface.co/Xenova/opus-mt-en-ar), one model per language                               | Apache 2.0; German is CC BY 4.0 ([Helsinki-NLP](https://huggingface.co/Helsinki-NLP/opus-mt-en-de)) |

Each model is about 110 MB and is downloaded once from Hugging Face, the first time it is needed. Until then the app stays usable: search matches words, moods match genres, and the page stays in English with a note. They are stored in `apps/api/.models`, or in the `models` volume with Docker. Set `LOCAL_MODELS=false` to turn them off.

### Claude (optional, billed)

The app runs in a free mode by default: no Anthropic account, no key and no charges. The right-hand column below shows what it does. To use Claude instead, which is billed to an Anthropic Console account or its credits, set `AI_ENABLED=true` and provide credentials:

- **Developing with Node:** in `apps/api/.env`. Sign in once with Anthropic’s `ant auth login` ([CLI quickstart](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)), or set `ANTHROPIC_API_KEY`.
- **Docker or a server:** set `ANTHROPIC_API_KEY` in the root `.env` or the host’s secret store.

Credentials are read only by the API process and never reach the browser.

| Feature                                            | With AI                                                        | Without AI, or when it fails                                                                                                                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Film assistant (chat button, bottom right)         | Answers from catalog searches, with film cards                 | Free mode: the local model matches stories, genres, moods, years and length, follows up on earlier messages, and says so when nothing fits. If a live AI call fails, a message with a retry button |
| Library suggestions, and moods you describe        | Claude picks from eligible films and explains why              | Matched by mood, genre and director, and labeled                                                                                                                                                   |
| Summary on a film’s page, with or without spoilers | Written from the catalog and Wikipedia, with a link            | Catalog synopsis; no spoiler version                                                                                                                                                               |
| Admin Copilot: look up details                     | Adds a draft synopsis and genre choices                        | Facts from Wikidata only                                                                                                                                                                           |
| Mood suggestions in the film editor                | The local model in both cases; an admin accepts and saves them | The same                                                                                                                                                                                           |
| Similar films, news headlines, duplicate warnings  | No model involved                                              | Unchanged                                                                                                                                                                                          |

News comes from the public feeds of The Guardian, Variety, Deadline, /Film and The Hollywood Reporter. It needs no key but does need internet access.

## Develop with Node

Requires Node.js 22.18+ and PostgreSQL 16. Use npm and the committed lockfile.

```powershell
Copy-Item apps/api/.env.example apps/api/.env
# Edit DATABASE_URL to point to your database; APP_ORIGIN defaults to localhost:5173.
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed:recent
npm run dev
```

Frontend: http://localhost:5173. API: http://localhost:3000. Vite forwards `/api` to the backend. For PostgreSQL via Docker, prepare root `.env` as above and run `docker compose up -d db` first. Match the host port and password in `apps/api/.env`. Never commit `.env` files.

To make your registered account an admin, run this and sign in again:

```powershell
npm run admin:promote -w @frame/api -- your-email@example.com
```

Backend only, after setup:

```powershell
npm run build -w @frame/contracts
npm run dev -w @frame/api
```

For built code: `npm run build`, then `npm run start -w @frame/api`.

## Checks

```powershell
npm run db:generate
npm run typecheck
npm run lint
npm run format:check
npm run evaluate:chat -w @frame/api  # optional: relevance on the real local model
npm test
npm run build
```

Integration tests delete records in their dedicated database; its name must end in `_test`. Never point them at application data.

```powershell
docker compose exec db createdb -U frame frame_test
$env:TEST_DATABASE_URL='postgresql://frame:YOUR_PASSWORD@localhost:5432/frame_test?schema=public'
$env:DATABASE_URL=$env:TEST_DATABASE_URL
npm run db:migrate
npm run test:integration
Remove-Item Env:DATABASE_URL
Remove-Item Env:TEST_DATABASE_URL
```

Adjust port if using `POSTGRES_PORT`. [Verification](docs/VERIFICATION.md) records what actually passed and what remains untested.

## Behavior and scope

Discover opens with a sliding banner, then Suggestions (films an admin features), the mood picker, recent additions and a genre browser. Rows loop endlessly with arrows, and pointing at a film plays part of its trailer. You can pick several moods at once; films with all of them come first.

Explore holds the full collection. Type a title, a keyword or a sentence in any supported language, and combine it with moods, genre, year and sorting. From the results you can pass the same question to the assistant. News has its own page.

Resting the pointer on a card enlarges it and plays 15 seconds of the trailer, then shows pictures from it. Browsers allow sound only after a first click on the page; the speaker button mutes every preview at once, and the slider beside it sets their volume. A film’s page uses a different scene from its card when the trailer provides one.

The language menu and the settings button are at the top right. Settings cover dark, light or automatic theme, text size, high contrast, less motion, trailer previews, their sound and its volume; they are kept in the browser.

Artwork credits appear on movie details, with the trailer or full film where one is linked: YouTube trailers and video files play on the page, other links open in a new tab. Registration includes DOB; library items can be saved, marked watched, moved back and removed. Admins can create, edit, classify and delete movies. Loading, retry, empty, validation and success states are provided throughout. Routes are lazy-loaded; session changes clear account-scoped caches. Authentication uses HttpOnly cookies, never browser-stored tokens. All role, content and ownership decisions remain enforced by the API.

Conversations with the assistant are not stored. Email verification, password recovery, external age verification and distributed rate limiting remain outside scope. DOB is self-reported. The API is intended for a single instance because its rate limiter is process-local.

See [API reference](docs/API.md), [decisions and AI usage](docs/DECISIONS.md), and [seed provenance](apps/api/prisma/data/provenance.json).
