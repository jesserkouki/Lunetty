CREATE TYPE "StockUnit" AS ENUM ('piece', 'paire', 'boite');
CREATE TYPE "ContactLensWearType" AS ENUM ('journaliere', 'mensuel');

ALTER TABLE "stocks"
  ADD COLUMN "stock_unit" "StockUnit" NOT NULL DEFAULT 'piece',
  ADD COLUMN "box_content" INTEGER,
  ADD COLUMN "lens_wear_type" "ContactLensWearType";

UPDATE "stocks"
SET "stock_unit" = CASE
  WHEN "item_type"::text = 'PRESCRIPTION_GLASSES' THEN 'paire'::"StockUnit"
  WHEN "item_type"::text = 'CONTACT_LENS' THEN 'boite'::"StockUnit"
  ELSE 'piece'::"StockUnit"
END;

ALTER TABLE "stocks"
  ADD CONSTRAINT "stocks_box_content_positive"
  CHECK ("box_content" IS NULL OR "box_content" > 0);
