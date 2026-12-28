ALTER TABLE "articles_commande"
ADD COLUMN "lens_technical_options" JSONB;

ALTER TABLE "lignes_commandes_achat"
ADD COLUMN "lens_technical_options" JSONB;

UPDATE "articles_commande"
SET "lens_technical_options" = jsonb_build_object(
  'yeux',
  jsonb_build_array(
    jsonb_strip_nulls(jsonb_build_object(
      'cote', 'DROIT',
      'conception_verre', "lens_snapshot"->'conception_verre',
      'traitement_verre', "lens_snapshot"->'traitement_verre'
    )),
    jsonb_strip_nulls(jsonb_build_object(
      'cote', 'GAUCHE',
      'conception_verre', "lens_snapshot"->'conception_verre',
      'traitement_verre', "lens_snapshot"->'traitement_verre'
    ))
  )
)
WHERE "lens_snapshot" IS NOT NULL
  AND (
    "lens_snapshot" ? 'conception_verre'
    OR "lens_snapshot" ? 'traitement_verre'
  );

UPDATE "lignes_commandes_achat"
SET "lens_technical_options" = jsonb_build_object(
  'yeux',
  jsonb_build_array(
    jsonb_strip_nulls(jsonb_build_object(
      'cote', 'DROIT',
      'conception_verre', "lens_snapshot"->'conception_verre',
      'traitement_verre', "lens_snapshot"->'traitement_verre'
    )),
    jsonb_strip_nulls(jsonb_build_object(
      'cote', 'GAUCHE',
      'conception_verre', "lens_snapshot"->'conception_verre',
      'traitement_verre', "lens_snapshot"->'traitement_verre'
    ))
  )
)
WHERE "lens_snapshot" IS NOT NULL
  AND (
    "lens_snapshot" ? 'conception_verre'
    OR "lens_snapshot" ? 'traitement_verre'
  );
