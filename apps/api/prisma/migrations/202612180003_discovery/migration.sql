ALTER TABLE "Movie"
  ADD COLUMN "backdropUrl" VARCHAR(2048),
  ADD COLUMN "artworkCredit" VARCHAR(1000),
  ADD COLUMN "artworkSource" VARCHAR(2048),
  ADD COLUMN "editorialPick" BOOLEAN NOT NULL DEFAULT false;
