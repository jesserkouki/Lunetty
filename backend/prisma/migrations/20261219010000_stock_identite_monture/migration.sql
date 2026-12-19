CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE "stocks"
  ADD COLUMN "brand" VARCHAR(120),
  ADD COLUMN "model" VARCHAR(160),
  ADD COLUMN "reference" VARCHAR(160),
  ADD COLUMN "color" VARCHAR(100),
  ADD COLUMN "color_code" VARCHAR(60),
  ADD COLUMN "calibre_mm" INTEGER,
  ADD COLUMN "bridge_mm" INTEGER,
  ADD COLUMN "temple_mm" INTEGER,
  ADD COLUMN "barcode" VARCHAR(14),
  ADD COLUMN "normalized_search" TEXT;

CREATE INDEX "stocks_location_id_brand_model_idx"
  ON "stocks"("location_id", "brand", "model");
CREATE INDEX "stocks_barcode_idx" ON "stocks"("barcode");
CREATE INDEX "stocks_normalized_search_trgm_idx"
  ON "stocks" USING GIN ("normalized_search" gin_trgm_ops);

WITH source AS (
  SELECT
    stock_row."id",
    BTRIM(COALESCE(stock_row."brand_reference", '')) AS raw_reference,
    regexp_match(
      BTRIM(COALESCE(stock_row."brand_reference", '')),
      '^([[:alnum:]]+)(?:[[:space:]]+([[:alnum:]]+))?(?:[[:space:]]+([[:alnum:]]+))?'
    ) AS parts,
    regexp_match(
      BTRIM(COALESCE(stock_row."brand_reference", '')),
      '([0-9]{2})[[:space:]]*(?:[□▯☐xX×/-]|[[:space:]])[[:space:]]*([0-9]{2})[[:space:]]+([0-9]{3})'
    ) AS dimensions,
    product."brand" AS catalogue_brand,
    product."model" AS catalogue_model,
    product."reference" AS catalogue_reference,
    variant."color_name" AS catalogue_color,
    variant."color_code" AS catalogue_color_code,
    variant."ean" AS catalogue_barcode
  FROM "stocks" stock_row
  LEFT JOIN "catalogue_products" product
    ON product."id" = stock_row."catalogue_product_id"
  LEFT JOIN "catalogue_product_variants" variant
    ON variant."id" = stock_row."catalogue_variant_id"
  WHERE stock_row."item_type" = 'FRAME'
),
parsed AS (
  SELECT
    "id",
    CASE
      WHEN parts[1] ~ '^[[:alpha:]]{2}$' AND parts[2] ~ '^[0-9]{4}$'
        THEN parts[1] || ' ' || parts[2]
      ELSE parts[1]
    END AS parsed_reference,
    CASE
      WHEN parts[1] ~ '^[[:alpha:]]{2}$' AND parts[2] ~ '^[0-9]{4}$'
        THEN CASE WHEN parts[3] ~ '^[[:alnum:]]{3,4}$' THEN parts[3] END
      ELSE CASE WHEN parts[2] ~ '^[[:alnum:]]{3,4}$' THEN parts[2] END
    END AS parsed_color_code,
    dimensions,
    catalogue_brand,
    catalogue_model,
    catalogue_reference,
    catalogue_color,
    catalogue_color_code,
    catalogue_barcode
  FROM source
)
UPDATE "stocks" AS stock
SET
  "reference" = COALESCE(stock."reference", NULLIF(parsed.parsed_reference, '')),
  "color_code" = COALESCE(stock."color_code", parsed.parsed_color_code),
  "calibre_mm" = COALESCE(stock."calibre_mm", NULLIF(parsed.dimensions[1], '')::INTEGER),
  "bridge_mm" = COALESCE(stock."bridge_mm", NULLIF(parsed.dimensions[2], '')::INTEGER),
  "temple_mm" = COALESCE(stock."temple_mm", NULLIF(parsed.dimensions[3], '')::INTEGER),
  "normalized_search" = NULLIF(
    REGEXP_REPLACE(
      TRANSLATE(
        LOWER(CONCAT_WS(
          ' ',
          COALESCE(stock."brand", parsed.catalogue_brand),
          COALESCE(stock."model", parsed.catalogue_model),
          COALESCE(stock."reference", parsed.parsed_reference, parsed.catalogue_reference),
          COALESCE(stock."color", parsed.catalogue_color),
          COALESCE(stock."color_code", parsed.parsed_color_code, parsed.catalogue_color_code),
          COALESCE(stock."barcode", parsed.catalogue_barcode),
          stock."frame_size",
          COALESCE(parsed.dimensions[1], ''),
          COALESCE(parsed.dimensions[2], ''),
          COALESCE(parsed.dimensions[3], '')
        )),
        'àáâäãåèéêëìíîïòóôöõùúûüýÿçñ',
        'aaaaaaeeeeiiiiooooouuuuyycn'
      ),
      '[^a-z0-9]',
      '',
      'g'
    ),
    ''
  )
FROM parsed
WHERE stock."id" = parsed."id";

UPDATE "stocks"
SET "normalized_search" = NULLIF(
  REGEXP_REPLACE(
    TRANSLATE(
      LOWER(CONCAT_WS(
        ' ',
        "brand",
        "model",
        "reference",
        "color",
        "color_code",
        "barcode",
        "frame_size",
        "brand_reference"
      )),
      'àáâäãåèéêëìíîïòóôöõùúûüýÿçñ',
      'aaaaaaeeeeiiiiooooouuuuyycn'
    ),
    '[^a-z0-9]',
    '',
    'g'
  ),
  ''
)
WHERE "normalized_search" IS NULL;

DO $$
DECLARE
  filled_count INTEGER;
  unfilled_count INTEGER;
BEGIN
  SELECT
    COUNT(*) FILTER (
      WHERE "reference" IS NOT NULL
         OR "color_code" IS NOT NULL
         OR "calibre_mm" IS NOT NULL
         OR "bridge_mm" IS NOT NULL
         OR "temple_mm" IS NOT NULL
    ),
    COUNT(*) FILTER (
      WHERE "reference" IS NULL
        AND "color_code" IS NULL
        AND "calibre_mm" IS NULL
        AND "bridge_mm" IS NULL
        AND "temple_mm" IS NULL
    )
  INTO filled_count, unfilled_count
  FROM "stocks"
  WHERE "item_type" = 'FRAME';

  RAISE NOTICE 'Backfill montures : % lignes remplies, % lignes non remplies.',
    filled_count, unfilled_count;
END $$;
