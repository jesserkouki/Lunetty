BEGIN;

LOCK TABLE "commandes", "rendez_vous" IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
    phone_conflict_groups INTEGER;
    email_conflict_groups INTEGER;
BEGIN
    WITH client_pairs AS (
        SELECT "magasin_id", "utilisateur_id"
        FROM "commandes"
        WHERE "utilisateur_id" IS NOT NULL
        UNION
        SELECT "magasin_id", "utilisateur_id"
        FROM "rendez_vous"
        WHERE "utilisateur_id" IS NOT NULL
    ),
    candidates AS (
        SELECT
            pairs."magasin_id",
            pairs."utilisateur_id",
            NULLIF(BTRIM(users."phone"), '') AS telephone,
            NULLIF(LOWER(BTRIM(users."email")), '') AS email
        FROM client_pairs pairs
        INNER JOIN "utilisateurs" users ON users."id" = pairs."utilisateur_id"
    )
    SELECT COUNT(*)::INTEGER
    INTO phone_conflict_groups
    FROM (
        SELECT "magasin_id", telephone
        FROM candidates
        WHERE telephone IS NOT NULL
        GROUP BY "magasin_id", telephone
        HAVING COUNT(*) > 1
    ) conflicts;

    WITH client_pairs AS (
        SELECT "magasin_id", "utilisateur_id"
        FROM "commandes"
        WHERE "utilisateur_id" IS NOT NULL
        UNION
        SELECT "magasin_id", "utilisateur_id"
        FROM "rendez_vous"
        WHERE "utilisateur_id" IS NOT NULL
    ),
    candidates AS (
        SELECT
            pairs."magasin_id",
            pairs."utilisateur_id",
            NULLIF(LOWER(BTRIM(users."email")), '') AS email
        FROM client_pairs pairs
        INNER JOIN "utilisateurs" users ON users."id" = pairs."utilisateur_id"
    )
    SELECT COUNT(*)::INTEGER
    INTO email_conflict_groups
    FROM (
        SELECT "magasin_id", email
        FROM candidates
        WHERE email IS NOT NULL
        GROUP BY "magasin_id", email
        HAVING COUNT(*) > 1
    ) conflicts;

    IF phone_conflict_groups > 0 OR email_conflict_groups > 0 THEN
        RAISE EXCEPTION
            'ClientMagasin backfill blocked: % duplicate telephone groups and % duplicate email groups within a store. Resolve these records before retrying.',
            phone_conflict_groups,
            email_conflict_groups;
    END IF;
END $$;

-- CreateEnum
CREATE TYPE "SourceClientMagasin" AS ENUM ('COMPTOIR', 'EN_LIGNE', 'RENDEZ_VOUS', 'IMPORT');

-- AlterTable
ALTER TABLE "commandes" ADD COLUMN     "client_magasin_id" UUID,
ALTER COLUMN "utilisateur_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ordonnances" ADD COLUMN     "client_magasin_id" UUID,
ALTER COLUMN "client_profile_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rendez_vous" ADD COLUMN     "client_magasin_id" UUID,
ALTER COLUMN "utilisateur_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "clients_magasins" (
    "id" UUID NOT NULL,
    "magasin_id" UUID NOT NULL,
    "utilisateur_id" UUID,
    "profil_client_id" UUID,
    "prenom" VARCHAR(100) NOT NULL,
    "nom" VARCHAR(100) NOT NULL,
    "telephone" VARCHAR(30),
    "email" VARCHAR(255),
    "date_naissance" DATE,
    "adresse_ligne" VARCHAR(255),
    "adresse_ville" VARCHAR(100),
    "numero_cnam" VARCHAR(80),
    "mutuelle" VARCHAR(120),
    "notes" TEXT,
    "source" "SourceClientMagasin" NOT NULL DEFAULT 'COMPTOIR',
    "consentement_donnees_le" TIMESTAMPTZ(6),
    "consentement_communications_le" TIMESTAMPTZ(6),
    "cree_par_id" UUID,
    "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(6) NOT NULL,
    "supprime_le" TIMESTAMPTZ(6),

    CONSTRAINT "clients_magasins_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "clients_magasins_magasin_id_telephone_key"
ON "clients_magasins"("magasin_id", "telephone");

CREATE UNIQUE INDEX "clients_magasins_magasin_id_email_key"
ON "clients_magasins"("magasin_id", "email");

CREATE UNIQUE INDEX "clients_magasins_magasin_id_utilisateur_id_key"
ON "clients_magasins"("magasin_id", "utilisateur_id");

WITH client_pairs AS (
    SELECT "magasin_id", "utilisateur_id"
    FROM "commandes"
    WHERE "utilisateur_id" IS NOT NULL
    UNION
    SELECT "magasin_id", "utilisateur_id"
    FROM "rendez_vous"
    WHERE "utilisateur_id" IS NOT NULL
)
INSERT INTO "clients_magasins" (
    "id",
    "magasin_id",
    "utilisateur_id",
    "profil_client_id",
    "prenom",
    "nom",
    "telephone",
    "email",
    "date_naissance",
    "source",
    "cree_le",
    "modifie_le"
)
SELECT
    gen_random_uuid(),
    pairs."magasin_id",
    users."id",
    profile."id",
    users."prenom",
    users."nom_famille",
    NULLIF(BTRIM(users."phone"), ''),
    NULLIF(LOWER(BTRIM(users."email")), ''),
    profile."date_naissance",
    'EN_LIGNE'::"SourceClientMagasin",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM client_pairs pairs
INNER JOIN "utilisateurs" users ON users."id" = pairs."utilisateur_id"
LEFT JOIN "profils_clients" profile ON profile."utilisateur_id" = users."id"
ON CONFLICT ("magasin_id", "utilisateur_id") DO NOTHING;

UPDATE "commandes" orders
SET "client_magasin_id" = clients."id"
FROM "clients_magasins" clients
WHERE orders."client_magasin_id" IS NULL
  AND clients."magasin_id" = orders."magasin_id"
  AND clients."utilisateur_id" = orders."utilisateur_id";

UPDATE "rendez_vous" appointments
SET "client_magasin_id" = clients."id"
FROM "clients_magasins" clients
WHERE appointments."client_magasin_id" IS NULL
  AND clients."magasin_id" = appointments."magasin_id"
  AND clients."utilisateur_id" = appointments."utilisateur_id";

ALTER TABLE "clients_magasins"
ADD CONSTRAINT "clients_magasins_has_contact_check"
CHECK ("telephone" IS NOT NULL OR "email" IS NOT NULL OR "utilisateur_id" IS NOT NULL);

ALTER TABLE "commandes"
ADD CONSTRAINT "commandes_has_client_check"
CHECK ("utilisateur_id" IS NOT NULL OR "client_magasin_id" IS NOT NULL);

ALTER TABLE "rendez_vous"
ADD CONSTRAINT "rendez_vous_has_client_check"
CHECK ("utilisateur_id" IS NOT NULL OR "client_magasin_id" IS NOT NULL);

ALTER TABLE "ordonnances"
ADD CONSTRAINT "ordonnances_has_client_check"
CHECK ("client_profile_id" IS NOT NULL OR "client_magasin_id" IS NOT NULL);

-- CreateIndex
CREATE INDEX "clients_magasins_magasin_id_nom_prenom_idx" ON "clients_magasins"("magasin_id", "nom", "prenom");

-- CreateIndex
CREATE INDEX "clients_magasins_magasin_id_supprime_le_idx" ON "clients_magasins"("magasin_id", "supprime_le");

-- CreateIndex
-- CreateIndex
CREATE INDEX "commandes_magasin_id_client_magasin_id_idx" ON "commandes"("magasin_id", "client_magasin_id");

-- CreateIndex
CREATE INDEX "ordonnances_client_magasin_id_idx" ON "ordonnances"("client_magasin_id");

-- CreateIndex
CREATE INDEX "rendez_vous_magasin_id_client_magasin_id_idx" ON "rendez_vous"("magasin_id", "client_magasin_id");

-- AddForeignKey
ALTER TABLE "clients_magasins" ADD CONSTRAINT "clients_magasins_magasin_id_fkey" FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients_magasins" ADD CONSTRAINT "clients_magasins_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients_magasins" ADD CONSTRAINT "clients_magasins_profil_client_id_fkey" FOREIGN KEY ("profil_client_id") REFERENCES "profils_clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients_magasins" ADD CONSTRAINT "clients_magasins_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordonnances" ADD CONSTRAINT "ordonnances_client_magasin_id_fkey" FOREIGN KEY ("client_magasin_id") REFERENCES "clients_magasins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commandes" ADD CONSTRAINT "commandes_client_magasin_id_fkey" FOREIGN KEY ("client_magasin_id") REFERENCES "clients_magasins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rendez_vous" ADD CONSTRAINT "rendez_vous_client_magasin_id_fkey" FOREIGN KEY ("client_magasin_id") REFERENCES "clients_magasins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
