# Decisions

## Architecture & trade-offs

### Backend

- One Express process, one PostgreSQL database. Controllers validate HTTP input and enforce route roles. Services handle business operations. Repositories isolate nontrivial catalog queries and auth persistence; the small watchlist service uses Prisma directly.
- PostgreSQL-backed opaque sessions; only SHA-256 token digests are persisted. Tokens contain 256 random bits. Passwords use Node scrypt with random 128-bit salts and timing-safe comparisons. HTTPS protects cookie transit in production.
- Every unsafe request requires the configured exact Origin, including credential endpoints, as CSRF protection. SameSite cookies supplement this check. CLI clients must send Origin too. Deploy the UI/API on the same origin.
- Date-only DOB is stored as a PostgreSQL DATE. Age uses UTC calendar boundaries, with February 29 birthdays advancing on March 1 in non-leap years. DOB cannot be edited via the API. Unclassified movies fail closed. Admins are trusted reviewers and bypass content age restrictions.
- Content predicates are part of database queries, before pagination/counts. Hidden detail IDs return 404. Watchlist reads re-evaluate classification, so previously added movies can become hidden. Writes never accept an owner ID. Database composite keys prevent duplicate watchlist entries.
- Database constraints defend basic movie ranges and FK integrity. Zod rejects unknown API fields, malformed UUIDs, invalid dates, and unbounded queries. SQL is parameterized through Prisma.
- Seed data is vendored factual metadata from an MIT-licensed source, with per-record Wikipedia links, source hash, and license. No API keys or network calls are required to seed. Missing classifications are never inferred from genres. Existing records are preserved on repeat runs; this is an insert-only baseline, not a catalog synchronization job.
- In-memory rate limiting fits the single-instance take-home scope. Multiple replicas need a shared limiter. There is no email verification or trusted proof of DOB in Phase 1; these need product policy before production rollout. Account recovery and self-service account deletion are also out of scope.
- The AI module is one folder in the API rather than a separate service or package. It calls the existing movie and watchlist services, so there is one implementation of the catalog and the age policy.

Implementation references: [Express security guidance](https://expressjs.com/en/advanced/best-practice-security/) and [Prisma migration deployment](https://www.prisma.io/docs/orm/prisma-client/deployment/deploy-database-changes-with-prisma-migrate).

### Frontend, catalog and deployment

- React Router splits screen bundles. TanStack Query keys include account ID, role and DOB; login/logout remove previous content caches. Session expiry redirects protected screens. Server authorization remains authoritative even if a client cache or route is modified.
- React Hook Form uses shared Zod field contracts, converting HTML strings to explicit numbers/nulls for admin submissions. Unknown metadata stays blank; unclassified is the default.
- The additive migration adds nullable HTTPS poster URLs and WATCHLIST/WATCHED status. Existing rows retain their IDs, ownership and classifications; no baseline backend/database replacement was performed.
- Tailwind and local shadcn/ui-style primitives use Radix Dialog/Slot for accessible interactions. No remote font or fabricated poster collection is required. Reduced-motion preferences, visible focus, form labels, status states and mobile wrapping are included.
- Editors’ picks and artwork metadata are ordinary admin-edited movie fields. Discover reads them through the same age-filtered list endpoint (`collection=editors-picks`), so a restricted pick never appears to ineligible viewers. The baseline seed contains no picks or artwork.
- Discover is composed from existing list queries (suggestions, newest, genre, and one page of the catalog that changes daily). Shelves with nothing eligible are hidden. “Suggestions” is the display name of the `editorialPick` field; the API name was kept. The full collection lives on Explore, and old filter links to Discover redirect there.
- Rows show three copies of their films and jump back by one copy when scrolling ends, so they loop in both directions. Only one copy is exposed to keyboards and screen readers.
- Display settings are kept in the browser, not the account, so they work for visitors and need no request.
- The recent-films seed (`db:seed:recent`) stores each film’s source and rating in `recent.json`. Films without a published rating were left out. FSK ages are used literally. BBFC U and PG and MPA G and PG map to 0, BBFC 12A/15/18 to 12/15/18, PG-13 to 13 and R to 17; where several are listed, the strictest applies. PG advises parental guidance but sets no minimum age, so it counts as all ages here; raise individual films in Admin if you prefer. Facts and ratings come from Wikidata and can be wrong. Synopses were written for this project.
- Artwork is a still from each official trailer, loaded from KinoCheck or YouTube with a credit. Film pages use other frames from the same trailer, so they differ from the card; films without a trailer have no artwork and show a placeholder. Posters would need a licensed source such as a TMDB key. These images belong to the studios; check usage rights before publishing.
- `trailerUrl` points to official trailers on YouTube. On a film’s page the player (`youtube-nocookie.com`) loads only after a click. Pointing at a card or the featured banner shows a loading ring, then 15 seconds of the trailer with its sound, then still pictures from it. This contacts YouTube. If the video has not started after eight seconds, or may only play on YouTube, the pictures are shown instead; touch screens, reduced-motion settings and the “Play trailers on hover” switch prevent previews. Every card and the banner behave the same: a small title, two lines of the description and the clip. Sound is on by default, but browsers refuse it until the visitor has clicked or typed on the page, so until then previews are silent. The speaker button on a preview and the “Preview sound” setting are one choice for all previews, remembered in the browser. The slider beside each sets the volume the same way: down to zero mutes, and turning the sound on again returns to the last level. The video is revealed about three seconds after YouTube reports that it is playing, once its own controls have cleared. The page connects to YouTube’s image and player hosts in advance to make this faster. This is the only player, and it is the only frame source the production CSP allows. `watchUrl` is empty for every recent film, because there are no free legal copies of new releases; admins can add a link they have rights to.
- The seed is a snapshot from December 2026 and insert-only. It does not follow new releases, and rerunning it does not change films that already exist.
- Caddy provides same-origin static hosting and API proxying. Local HTTP and future HTTPS use separate Compose files so development cookie settings and database host ports are not inherited into production.

## AI usage

### In the product

**Access control is in code, not in the prompt.** Each operation starts from films the existing services return for the current viewer, so restricted records never reach the model. Afterwards:

- The assistant’s tools run with the viewer’s own permissions. Arguments are validated with Zod, and none of them accepts a user ID or an age.
- Film IDs in an answer are kept only if a tool returned them in that exchange, and are then read again from the database with the age filter. Recommendations refer to films by list number and get the same second check.
- Replies, reasons and summaries are scanned for titles the viewer may not see, and replaced with safe text if one appears.
- News shows only headlines that name a film the viewer can open, and drops any that also name a hidden one.

**What is sent to Anthropic:** the user’s messages or mood, and for eligible films the title, year, director, genres, runtime and synopsis. Library suggestions send the titles and genres of up to 20 saved films. In the assistant, saved films and their status are sent only if the model looks them up for a signed-in user. Emails, dates of birth, ages and user IDs are never added. Wikipedia, Wikidata and the news sites receive film titles or public IDs, never user data.

**Grounding.** Summaries use the catalog entry and the film’s Wikipedia article, found by exact Wikidata ID, and link to it. The spoiler-free version is written without sending the plot section; the spoiler version is refused when there is no sourced plot. Admin facts (year, director, runtime) come from Wikidata, not the model. When several films share a title, the lookup asks for a year rather than guessing. Suggestions only fill the form: an admin applies each one and saves. Age ratings are never suggested.

**Local open-source models.** These run in the API process and cost nothing. One multilingual model turns text into vectors, and three features share it:

- **Moods and keywords.** Candidate phrases are taken from each synopsis, and the ones closest to its overall meaning become keywords (the KeyBERT method). The film’s genres and text are then compared with a short description of each mood, giving up to five. This runs in the background for new or edited films.
- **Reviewed moods.** One nullable column, `Movie.moodsReviewedAt`, separates automatic moods (null) from an admin’s decision (the time it was made). It is set only when a create or update request contains `moods`, even an empty list; the editor leaves `moods` out unless the admin touched them. `taggedAt` still only means “the current text has been read”. An edit to the genres or synopsis clears it, and the background job then refreshes the keywords of every film but the moods of unreviewed ones only. The job checks `moodsReviewedAt` and `updatedAt` in the same database update that writes, so a review finished while it was working wins. Films that existed before the migration, imports and seeds count as unreviewed. There is no way back to automatic moods for a reviewed film; an admin can ask for suggestions instead.
- **Mood suggestions** in the editor use the same tagging code on the unsaved text and write nothing. If the model is off or not ready, the editor says so instead of falling back to rules. The genres influence the result as they do for automatic tags.
- **Search.** A question is compared with each eligible film’s text, alongside title, keyword and mood matches. The age filter runs first, so hidden films are never ranked.
- **The free assistant** compares a described story with each synopsis, as explained under “Free mode”. It is labeled as a small open-source model, not as Claude.

Translation uses one OPUS-MT model per language. The larger NLLB model was rejected because its license forbids commercial use. The browser sends the interface’s visible text to `/api/translate`. Titles, names, emails and what people type are marked as not translatable, so they stay as written; only some screen-reader labels, such as “Edit Hoppers”, include a title. The app’s own wording has fixed translations in `glossary.ts`, because single words give a model no context (“Trailer” became a towed trailer). Longer text such as synopses is translated by the model.

Model versions are pinned, downloads resume after a dropped connection, and every feature has a fallback while a model is missing.

**Placement.** The assistant is a chat button on every page rather than a page of its own, so a conversation continues while browsing. It is cleared when the account changes, so films shown to one viewer do not remain for the next.

**Free mode.** With AI off, which is the default, the assistant is a search with fixed replies, not a model that writes. `requests.ts` reads a message, `meaning.ts` compares it with films, and `chat.ts` chooses the reply.

- **Order.** The age filter runs first. Then come titles and directors, then limits, and only then the story. A film that breaks a limit is never ranked, and an unknown runtime never meets a length limit.
- **Limits** (genres, years, length, age) are read by rules, in the interface’s five languages. If a limit is unclear (“shorter”, “without clowns”), the assistant asks. Runtime, “family”, “war”, “crime” and “sports” count as limits only where they are not part of a story.
- **Follow-ups** combine the earlier messages of the same conversation, which the browser sends. “Under 90 minutes” refines the last request; a new genre or story starts again. Only the person’s own messages are read, because the browser could alter the replies. Nothing is stored.
- **Relevance.** A film’s score is the average of four similarities: the whole synopsis (counted twice), its closest phrase, and how well each word asked for is covered. Comparing whole texts alone did not work: “samurai”, which no film is about, scored higher than a real match for “a bank heist”. Films need at least 0.6 and may trail the best one by 0.15. These numbers are not percentages, and they apply only to this model.
- **Unrelated messages** are recognized by comparing them with two short lists of examples, film requests and everything else. If a message only leans towards unrelated, films need a score 0.1 higher. The no-match reply also says what the assistant is for, as some unrelated messages are not recognized.
- **Without the model,** limits still work. A story matches only films containing every word of it; otherwise the assistant says it cannot search by story.

The numbers were chosen with `npm run evaluate:chat`, which asks the real model labeled questions over the 250 recent films. Results are in [VERIFICATION.md](VERIFICATION.md#relevance-of-the-free-assistant). They favor showing nothing over showing a poor match. Run it again after changing the model or much of the catalog.

**Failure and cost limits.** One 45-second deadline covers a whole operation, including tool calls. Output tokens, tool rounds (6), message count and message length are capped. AI routes allow 20 requests per 10 minutes per account or IP address, and `AI_DAILY_LIMIT` caps model calls per server per day. Refusals, cut-off answers and malformed output count as failures, which lead to the fallbacks listed in the README.

**Choices**

- The module runs its own short tool loop on the Messages API instead of using hosted agents, so that the tools and checks stay inside this server.
- The default model is Claude Opus 5.5 at low effort; change it with `AI_MODEL`. If a safety classifier declines a request, Anthropic’s server-side fallback retries it on another Claude model.
- Recommendations are ranked by genre, director and wording first, and the model re-ranks up to 60 of them. Vectors are kept in memory; 250 films do not need a vector database.
- Nothing from the model is stored, and answers are not cached, so repeated summaries cost again.

**Known limits**

- The free assistant misses many stories told in other words than the synopsis (“an old man who steals wallets” does not find a film about a pickpocket). Synopses are one sentence long, which leaves little to compare.
- Moods, keywords and translations are made by small models and contain mistakes. The fixed translations were written with Claude and have not been reviewed by native speakers.
- The local models add several hundred megabytes of memory use once loaded, and each server instance loads its own.

- The model has general knowledge of cinema. The prompt and title scan keep it to the catalog, but a hidden film could be described without being named. One-word titles such as “Hope” are detected only in quotes or before a year, because they are also ordinary words.
- A Wikipedia introduction can itself contain a spoiler.
- News is matched by title, so an unrelated headline using the same phrase can appear. Feeds cover roughly the last two weeks.
- Limits are held in memory and reset on restart.

### In development

Claude Code and Codex were used as implementation assistants for the React screens, Express/Prisma modules, shared Zod contracts, tests and documentation. I treated their output as a draft: I inspected the existing API and schema first, kept the controller/service/repository boundaries, and verified changes with type checks, linting, automated tests, Docker smoke tests and browser inspection recorded in [VERIFICATION.md](VERIFICATION.md).

Two examples of corrections were important. An early AI-generated discovery design behaved like a search form, so it was rewritten around real catalog-backed featured films and horizontal collections. A generated translation glossary translated “Trailer” as a towed trailer in some languages; that output was rejected and replaced with reviewed, context-specific glossary entries. AI-generated metadata and age classifications were also kept out of authoritative fields until an admin reviews and saves them.

The deadline shortcuts are deliberate: the local embedding model is kept in process memory instead of adding a vector database, rate limiting is process-local, and the hosted Claude provider is optional. These choices keep the take-home runnable with Docker and no paid account, while the decisions above identify what would change for a multi-instance production deployment.
