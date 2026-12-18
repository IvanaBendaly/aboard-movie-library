# FRAME API

Base URL: `/api`. JSON requests and responses. Browser clients use `credentials: 'include'`. All POST/PATCH/DELETE requests, including login, must carry `Origin` exactly equal to `APP_ORIGIN`. The local default is `http://localhost:5173`. Cross-origin CORS is intentionally not enabled.

## Authentication

| Method | Route            | Input                          | Result                                          |
| ------ | ---------------- | ------------------------------ | ----------------------------------------------- |
| POST   | `/auth/register` | `{email,password,dateOfBirth}` | 201 `{user}`, session cookie                    |
| POST   | `/auth/login`    | `{email,password}`             | 200 `{user}`, rotated session cookie            |
| POST   | `/auth/logout`   | none                           | 204, current session revoked and cookie cleared |
| GET    | `/auth/me`       | none                           | 200 `{user}` or 401                             |

User: `{id,email,role,dateOfBirth}`. Dates use `YYYY-MM-DD`; DOB must be a real calendar date, not future, and age at most 120. Passwords are 12–128 characters; email is normalized to lowercase. Unknown registration fields (including `role`) are rejected. All accounts start as `MEMBER`. Password hashes and session tokens are never returned in JSON. Duplicate emails return 409; invalid login returns a generic 401.

Sessions expire after 168 hours by default, with no sliding extension. The cookie is HttpOnly, SameSite=Lax, Path=/ and Secure in production (`__Host-frame_session`; development name `frame_session`). Logging in replaces the presented session; other devices remain signed in. Logging out is idempotent and revokes only the presented session.

## Catalog

| Method | Route         | Access               | Result                            |
| ------ | ------------- | -------------------- | --------------------------------- |
| GET    | `/movies`     | Public, age-filtered | 200 paginated movies              |
| GET    | `/movies/:id` | Public, age-filtered | 200 movie or 404                  |
| POST   | `/movies`     | Admin                | 201 movie                         |
| PATCH  | `/movies/:id` | Admin                | 200 movie                         |
| DELETE | `/movies/:id` | Admin                | 204, watchlist references cascade |

Movie input:

```json
{
  "title": "Example title",
  "year": 2000,
  "director": "Example director",
  "genres": ["Drama"],
  "synopsis": "",
  "runtimeMinutes": 100,
  "minimumAge": 12,
  "posterUrl": null,
  "backdropUrl": null,
  "artworkCredit": null,
  "artworkSource": null,
  "editorialPick": false,
  "watchUrl": null,
  "trailerUrl": null
}
```

Required on creation: `title` (1–200 chars), `year` (1888–2100), `genres` (1–10 strings of 1–40 chars). Optional: director (null or 1–200 chars), synopsis (up to 5000 chars, default empty), runtimeMinutes (null or 1–1500), minimumAge (null or integer 0–21). Omitted classification defaults to null, never all-ages. PATCH accepts a nonempty subset and rejects unknown fields. IDs are UUIDs. Responses add `id`, `createdAt`, `updatedAt`. Internal seed identifiers are not exposed.

`posterUrl`, `backdropUrl`, `artworkSource`, `watchUrl` (full film) and `trailerUrl` are optional on creation (default null), nullable on PATCH, and always present in responses. Non-null values must be HTTPS URLs of at most 2048 characters. `artworkCredit` is null or up to 1000 characters. `editorialPick` is a boolean, default false; it never bypasses age rules. The API stores the URL; the browser loads the image or video. No external image scraping or invented poster metadata is performed.

List query:

| Parameter  | Allowed values                                                                 | Default |
| ---------- | ------------------------------------------------------------------------------ | ------- |
| search     | Up to 200 chars; title/director substring, or by meaning with `sort=relevance` | none    |
| moods      | Comma-separated mood names; a film must have all of them                       | none    |
| genre      | Exact genre, case-sensitive                                                    | none    |
| collection | editors-picks                                                                  | none    |
| year       | 1888–2100                                                                      | none    |
| sort       | title, year, createdAt, relevance                                              | title   |
| order      | asc, desc                                                                      | asc     |
| page       | 1–100000                                                                       | 1       |
| pageSize   | 1–100                                                                          | 20      |

All criteria combine with AND; search matches title OR director.

With `sort=relevance` and a `search`, results are ranked by title, meaning, keywords and mood, and the response adds `understood`: the moods recognized in the text. The moods are Cozy, Funny, Feel-good, Romantic, Exciting, Adventurous, Tense, Scary, Dark, Mysterious, Moving, Thought-provoking, Inspiring, Magical, Futuristic and Musical. Every movie has `moods` and `keywords`. Keywords are always filled in by the server. Moods are too, unless an admin sends `moods` when creating or updating a film: up to 8 names from the list, where repeats are dropped and `[]` means deliberately none. That marks them as reviewed, and they are no longer changed automatically. Leaving `moods` out changes nothing. Admins also receive `moodsReviewedAt` (null while the moods are automatic) when they read, create or update one film; it can’t be set directly.

Every sort adds ID as a stable tie breaker. Pagination is offset-based; concurrent catalog edits may move records between page requests. Each response's count and data use one repeatable-read transaction.

```json
{
  "data": [],
  "pagination": { "page": 1, "pageSize": 20, "total": 0, "totalPages": 0 }
}
```

Anonymous viewers see only `minimumAge=0`. Members see classified movies whose minimumAge is no greater than their UTC calendar age. Unclassified and restricted movies are excluded from search, lists, counts, and watchlists, and return the same 404 as nonexistent IDs. Admins can see all movies for review.

## Personal watchlist

| Method | Route                 | Input                                          | Result                                                                                    |
| ------ | --------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------- |
| GET    | `/watchlist`          | page/pageSize/status query                     | 200 paginated `{movie,addedAt,status}` items                                              |
| GET    | `/watchlist/:movieId` | UUID path                                      | 200 `{status}` (`WATCHLIST`, `WATCHED`, or null if not saved); 404 for inaccessible movie |
| POST   | `/watchlist`          | `{movieId}`                                    | 204, idempotent addition                                                                  |
| PATCH  | `/watchlist/:movieId` | `{status:"WATCHLIST"}` or `{status:"WATCHED"}` | 204; 404 if no owned eligible entry                                                       |
| DELETE | `/watchlist/:movieId` | UUID path                                      | 204, idempotent removal                                                                   |

Authentication is mandatory. There is no user ID parameter: ownership always comes from the session. Addition requires current movie eligibility. Reads recheck current age and classification; hidden entries are omitted from both data and count. Removing a hidden entry is allowed without exposing its metadata. Unknown body/query fields are rejected.

New entries default to `WATCHLIST`; repeated additions preserve existing status. Optional list `status` accepts only `WATCHLIST` or `WATCHED`; omitted means both. Status changes and membership reads recheck eligibility and ownership. Marking an unsaved movie watched requires addition followed by PATCH.

## AI, similar films and news

| Method | Route                 | Access                               | Input                                                                  | Result                                                                                     |
| ------ | --------------------- | ------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| GET    | `/ai/status`          | Public                               | none                                                                   | `{enabled}`                                                                                |
| POST   | `/ai/chat`            | Public                               | `{messages:[{role,content}]}`                                          | `{reply,source,movies,reasons?,sources}`, or 503 if a live AI call fails                   |
| POST   | `/ai/moods`           | Admin                                | `{genres,synopsis}` (unsaved text is fine)                             | `{moods}`, possibly empty; saves nothing. 503 `MODEL_UNAVAILABLE` without the local model  |
| POST   | `/ai/recommendations` | Public for mood; sign-in for library | `{basis:"mood",mood?,moods?}` (one is required) or `{basis:"library"}` | `{source,moods?,data:[{movie,reason}]}`                                                    |
| POST   | `/ai/metadata`        | Admin                                | `{title,year?,movieId?}`                                               | `{suggestion,duplicates}`; nothing is saved                                                |
| POST   | `/movies/:id/summary` | Public, age-filtered                 | `{spoilers}`                                                           | `{summary,spoilers,source,references}`                                                     |
| GET    | `/movies/:id/similar` | Public, age-filtered                 | none                                                                   | `{source:"catalog",data:[{movie,reason}]}`                                                 |
| GET    | `/news`               | Public, age-filtered                 | optional `movieId` query                                               | `{data:[{title,url,publisher,publishedAt,movie}]}`, up to 30 for all films and 8 for one$1 |
| POST   | `/translate`          | Public                               | `{language,texts}`                                                     | `{ready,texts}`; `ready:false` while the model downloads                                   |

`source` is `ai` or `catalog`; `catalog` means no model output was used. Chat takes 1–12 messages of up to 2000 characters, starting and ending with a `user` message. A mood is 2–200 characters. Every film returned is a full catalog record the viewer may see, and hidden film IDs return 404 as elsewhere. `movieId` in a metadata request leaves that film out of the duplicate check.

`/translate` takes `ar`, `fr`, `es` or `de`, up to 40 texts and 15,000 characters, and allows 120 requests per minute per IP address. Choosing moods without describing one never calls a paid model.

With AI off, chat uses the local search model and reads only the `user` messages, combining follow-ups with earlier requests. `reasons` maps a film’s ID to what it matched; it is sent in this mode only. Unrelated requests and requests without a close match return no films. With AI on, the POST routes share a limit of 20 requests per 10 minutes per account, or per IP address for visitors. Extra error codes: `TRANSLATION_UNAVAILABLE`, `AI_UNAVAILABLE`, `NEWS_UNAVAILABLE` and `SOURCE_UNAVAILABLE` (503), `NO_PLOT_SOURCE` and `NO_SUMMARY_SOURCE` (404).

## Errors

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request",
    "requestId": "uuid",
    "details": [{ "path": ["email"], "message": "Invalid email" }]
  }
}
```

400: invalid JSON/validation/DOB. 401: login required or invalid credentials. 403: admin or trusted Origin required. 404: missing or inaccessible record. 409: duplicate record. 413: body exceeds 32KB. 429: rate limit. 503: AI, news or source lookup unavailable. 500: generic internal error, with no stack trace. Authentication is limited to 20 requests per IP per 15 minutes; all `/api` requests to 300 per IP per minute. Health/readiness responses are `{status:"ok"}`.

Example login (PowerShell):

```powershell
$headers=@{Origin='http://localhost:5173'}
$body=@{email='you@example.com';password='your long password'} | ConvertTo-Json
Invoke-RestMethod http://localhost:3000/api/auth/login -Method Post -Headers $headers -ContentType application/json -Body $body -SessionVariable frame
Invoke-RestMethod http://localhost:3000/api/movies -WebSession $frame
```

The executable shared schemas in `packages/contracts/src/index.ts` define request and response shapes. This reference is hand-maintained; no Swagger UI or generated OpenAPI is implemented.
