# Docker deployment

No remote deployment has been performed. Both Compose files were built and smoke-tested locally on Docker 29.9.2. The production file was run with `FRAME_DOMAIN=localhost`, where Caddy uses its own local certificate authority; a public certificate, DNS and firewall still need checking on the real host.

## Local complete stack

1. Install Docker Desktop/Engine with Linux container support and Compose v2.
2. Copy `.env.example` to `.env`; set a unique random URL-safe `POSTGRES_PASSWORD` (letters, digits, hyphens and underscores avoid URL encoding issues).
3. Run the following from the repository root:

```sh
docker compose config --quiet
docker compose up --build -d
docker compose run --rm --build tools npm run db:seed:recent
docker compose ps
curl --fail http://localhost:8080/api/ready
curl --fail http://localhost:8080/library
```

On Windows use `curl.exe` for these curl commands. Open http://localhost:8080, register, and promote the account:

```sh
docker compose run --rm --build tools npm run admin:promote -w @frame/api -- you@example.com
```

Sign in again. Review the seeded age ratings in Admin. Verify create/edit/delete with a temporary movie, save it to My Library, mark it watched, reload, and sign out. Check a direct `/movies/UUID` browser navigation to confirm SPA routing. Public users must not see unclassified/restricted titles.

Compose uses the project name `frame`. If another container already holds port 5432, including a database started from an earlier version of this file, set `POSTGRES_PORT` in `.env`.

Stop without deleting data: `docker compose down`. PostgreSQL data persists in a named volume. Do not use `down -v` unless intentionally destroying that database.

## Environment

| Variable              | Where                                                   | Meaning                                                                                                                |
| --------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| POSTGRES_PASSWORD     | Root `.env`, both Compose files                         | Required URL-safe database password; no committed real default                                                         |
| POSTGRES_PORT         | Root `.env`, local only                                 | Host loopback PostgreSQL port, default 5432; change if occupied                                                        |
| FRAME_DOMAIN          | Root `.env`, production only                            | Bare DNS hostname, e.g. movies.example.com, without scheme/path                                                        |
| SESSION_TTL_HOURS     | Root `.env`, production optional                        | Session lifetime; default 168                                                                                          |
| DATABASE_URL          | API, migrations, tools                                  | Compose derives it using private `db:5432`; Node development uses apps/api/.env                                        |
| APP_ORIGIN            | API                                                     | Exact allowed browser Origin: local http://localhost:8080, production https://FRAME_DOMAIN, Vite http://localhost:5173 |
| NODE_ENV              | API                                                     | Local development allows HTTP cookies; production enables Secure `__Host-` cookies                                     |
| TRUST_PROXY           | API                                                     | True only behind the supplied single trusted proxy; API has no published port                                          |
| PORT                  | API                                                     | Internal 3000                                                                                                          |
| AI_ENABLED            | API; root `.env` for Docker                             | `true` turns on model calls, which are billed; default `false`                                                         |
| ANTHROPIC_API_KEY     | API; root `.env` or secret store                        | Needed on a server when AI is on. Never sent to the browser or built into images                                       |
| AI_DAILY_LIMIT        | API; root `.env` for Docker                             | Model calls allowed per UTC day for the server; default 500                                                            |
| LOCAL_MODELS          | API; root `.env` for Docker                             | `false` turns off the free local models; default `true`                                                                |
| MODEL_DIR             | API with Node only                                      | Where models are stored; default `.models`. Docker uses the `models` volume                                            |
| $1 API with Node only | Optional overrides; default `claude-opus-5-5` and 45000 |
| SITE_ADDRESS          | Caddy                                                   | Local :8080 or production hostname                                                                                     |
| API_PROXY_TARGET      | Vite development only                                   | Optional backend target override; default http://localhost:3000                                                        |

No secrets are built into the frontend. Browser requests always use relative `/api` URLs with credentials. Caddy serves the built Vite files, handles SPA fallback, and forwards `/api/*` without rewriting the path. Only web is exposed in production; PostgreSQL and API stay on the Compose network. Production API runs as the Node user with development dependencies removed. Separate build/tools containers retain migration/seed tooling.

## HTTPS host setup (not yet executed on a public host)

Use a host running Docker with persistent storage and a hostname pointed at it. Make ports 80 and 443 available. Configure root `.env` with the database password and `FRAME_DOMAIN`. Use the production file alone; do not merge it with the local file:

```sh
docker compose -f compose.production.yaml config --quiet
docker compose -f compose.production.yaml up --build -d
docker compose -f compose.production.yaml run --rm --build tools npm run db:seed:recent
docker compose -f compose.production.yaml ps
curl --fail https://movies.example.com/api/ready
```

Caddy obtains/renews TLS certificates and stores them in its named volumes. Confirm the real hostname, certificate, frontend deep links, login cookie Secure/HttpOnly/SameSite flags, Origin checks and persistence before declaring deployment complete. Promote an account with the same CLI and production `-f` argument. No deployment credentials or AI keys are included in this repository. With AI on, send the assistant one message to confirm the key works: a missing or invalid key shows “AI isn’t available right now” and logs `ai_failed`. The API needs outbound HTTPS to Anthropic, Wikipedia, Wikidata and the news feeds, and to Hugging Face the first time each local model is used.

If using a provider-managed database or ingress later, adapt DATABASE_URL and proxy settings to that topology; the current trusted-proxy setting assumes exactly one trusted hop. Do not expose the API directly with that assumption.

## Updates and maintenance

Back up PostgreSQL before migration/deployment. Apply migrations through the one-shot migrate service, not schema reset/db push. For an existing deployment, build images, run migrations explicitly, then recreate services:

```sh
docker compose -f compose.production.yaml build
docker compose -f compose.production.yaml run --rm migrate
docker compose -f compose.production.yaml up -d
```

Schedule session cleanup externally if needed:

```sh
docker compose -f compose.production.yaml run --rm --build tools npm run sessions:prune -w @frame/api
```

Session expiry is enforced even without pruning. Use `docker compose logs --tail=100 api web migrate` to diagnose startup. `/api/health` checks the process; `/api/ready` checks PostgreSQL. Backups should be stored outside the container/volume and restore-tested. The configuration is for one API instance; scale-out requires shared rate limiting. Image tags should be pinned to reviewed digests for a release deployment.
