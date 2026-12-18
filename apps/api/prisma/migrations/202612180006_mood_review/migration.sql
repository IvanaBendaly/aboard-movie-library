-- Null: moods were tagged automatically. Existing films stay unreviewed.
ALTER TABLE "Movie" ADD COLUMN "moodsReviewedAt" TIMESTAMP(3);
