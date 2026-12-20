ALTER TABLE "magasins"
  ADD COLUMN "lens_options" JSONB NOT NULL DEFAULT '[]'::jsonb;
