CREATE TYPE "Role" AS ENUM ('MEMBER', 'ADMIN');
CREATE TABLE "User" (
  "id" UUID NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "dateOfBirth" DATE NOT NULL,
  "role" "Role" NOT NULL DEFAULT 'MEMBER',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "User_email_normalized" CHECK ("email" = lower("email"))
);
CREATE TABLE "Session" (
  "tokenHash" CHAR(64) NOT NULL,
  "userId" UUID NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Session_pkey" PRIMARY KEY ("tokenHash")
);
CREATE TABLE "Movie" (
  "id" UUID NOT NULL,
  "seedKey" TEXT,
  "title" VARCHAR(200) NOT NULL,
  "year" INTEGER NOT NULL,
  "director" VARCHAR(200),
  "genres" TEXT[] NOT NULL,
  "synopsis" TEXT NOT NULL DEFAULT '',
  "runtimeMinutes" INTEGER,
  "minimumAge" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Movie_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Movie_year_range" CHECK ("year" BETWEEN 1888 AND 2100),
  CONSTRAINT "Movie_minimumAge_range" CHECK ("minimumAge" BETWEEN 0 AND 21),
  CONSTRAINT "Movie_runtime_range" CHECK ("runtimeMinutes" BETWEEN 1 AND 1500),
  CONSTRAINT "Movie_genres_count" CHECK (cardinality("genres") BETWEEN 1 AND 10),
  CONSTRAINT "Movie_title_nonempty" CHECK (length(trim("title")) > 0)
);
CREATE TABLE "WatchlistEntry" (
  "userId" UUID NOT NULL,
  "movieId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WatchlistEntry_pkey" PRIMARY KEY ("userId", "movieId")
);
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "Movie_seedKey_key" ON "Movie"("seedKey");
CREATE INDEX "Session_userId_idx" ON "Session"("userId");
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");
CREATE INDEX "Movie_minimumAge_idx" ON "Movie"("minimumAge");
CREATE INDEX "Movie_year_id_idx" ON "Movie"("year", "id");
CREATE INDEX "Movie_title_id_idx" ON "Movie"("title", "id");
CREATE INDEX "Movie_genres_idx" ON "Movie" USING GIN ("genres");
CREATE INDEX "WatchlistEntry_movieId_idx" ON "WatchlistEntry"("movieId");
CREATE INDEX "WatchlistEntry_userId_createdAt_idx" ON "WatchlistEntry"("userId", "createdAt");
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WatchlistEntry" ADD CONSTRAINT "WatchlistEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WatchlistEntry" ADD CONSTRAINT "WatchlistEntry_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;
