ALTER TABLE "magasins"
  ADD COLUMN "offre_vendeur_id" UUID,
  ADD COLUMN "offre_vendeur_snapshot" JSONB;

ALTER TABLE "adhesions_magasins"
  ADD COLUMN "ai_assistant_enabled" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "magasins_offre_vendeur_id_idx"
  ON "magasins"("offre_vendeur_id");

ALTER TABLE "magasins"
  ADD CONSTRAINT "magasins_offre_vendeur_id_fkey"
  FOREIGN KEY ("offre_vendeur_id") REFERENCES "offres_vendeurs"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE "magasins" AS store
SET
  "offre_vendeur_id" = owner."offre_vendeur_id",
  "offre_vendeur_snapshot" = owner."offre_vendeur_snapshot"
FROM (
  SELECT DISTINCT ON (membership."magasin_id")
    membership."magasin_id",
    owner."offre_vendeur_id",
    owner."offre_vendeur_snapshot"
  FROM "adhesions_magasins" AS membership
  JOIN "utilisateurs" AS owner
    ON owner."id" = membership."utilisateur_id"
  WHERE membership."role" = 'OWNER'
    AND membership."status" = 'ACTIVE'
    AND owner."status" = 'ACTIVE'
    AND owner."supprime_le" IS NULL
  ORDER BY
    membership."magasin_id",
    membership."joined_at" ASC NULLS LAST,
    membership."cree_le" ASC
) AS owner
WHERE store."id" = owner."magasin_id"
  AND (
    owner."offre_vendeur_id" IS NOT NULL
    OR owner."offre_vendeur_snapshot" IS NOT NULL
  );
