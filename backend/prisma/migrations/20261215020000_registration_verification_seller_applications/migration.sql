CREATE TYPE "RegistrationStep" AS ENUM ('DETAILS', 'EMAIL', 'TELEPHONE', 'VENDEUR');
CREATE TYPE "VerificationChannel" AS ENUM ('EMAIL', 'SMS');
CREATE TYPE "SellerApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE UNIQUE INDEX "utilisateurs_phone_key" ON "utilisateurs"("phone");

CREATE TABLE "inscriptions_en_cours" (
  "id" UUID NOT NULL,
  "jeton_hash" VARCHAR(64) NOT NULL,
  "role" "PlatformRole" NOT NULL,
  "prenom" VARCHAR(100) NOT NULL,
  "nom" VARCHAR(100) NOT NULL,
  "email" VARCHAR(255) NOT NULL,
  "empreinte_mot_de_passe" VARCHAR(255),
  "telephone" VARCHAR(30),
  "clerk_user_id" VARCHAR(255),
  "email_verifie_le" TIMESTAMPTZ(6),
  "telephone_verifie_le" TIMESTAMPTZ(6),
  "etape" "RegistrationStep" NOT NULL DEFAULT 'DETAILS',
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "inscriptions_en_cours_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "codes_verification" (
  "id" UUID NOT NULL,
  "inscription_id" UUID NOT NULL,
  "canal" "VerificationChannel" NOT NULL,
  "empreinte_code" VARCHAR(64) NOT NULL,
  "expire_le" TIMESTAMPTZ(6) NOT NULL,
  "tentatives" INTEGER NOT NULL DEFAULT 0,
  "envoye_le" TIMESTAMPTZ(6) NOT NULL,
  "consomme_le" TIMESTAMPTZ(6),

  CONSTRAINT "codes_verification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "limites_envoi_codes" (
  "cle_hash" VARCHAR(64) NOT NULL,
  "fenetre_debut" TIMESTAMPTZ(6) NOT NULL,
  "nombre_envois" INTEGER NOT NULL DEFAULT 0,
  "dernier_envoi_le" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "limites_envoi_codes_pkey" PRIMARY KEY ("cle_hash")
);

CREATE TABLE "demandes_vendeurs" (
  "id" UUID NOT NULL,
  "utilisateur_id" UUID NOT NULL,
  "magasin_id" UUID,
  "nom_magasin" VARCHAR(160) NOT NULL,
  "adresse_ligne_1" VARCHAR(255) NOT NULL,
  "adresse_ville" VARCHAR(100) NOT NULL,
  "adresse_region" VARCHAR(100),
  "adresse_code_postal" VARCHAR(20),
  "statut" "SellerApplicationStatus" NOT NULL DEFAULT 'PENDING',
  "motif_refus" VARCHAR(1000),
  "modere_par_id" UUID,
  "modere_le" TIMESTAMPTZ(6),
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "demandes_vendeurs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "documents_demandes_vendeurs" (
  "id" UUID NOT NULL,
  "demande_id" UUID NOT NULL,
  "cle_stockage" VARCHAR(80) NOT NULL,
  "nom_fichier" VARCHAR(255) NOT NULL,
  "type_fichier" VARCHAR(80) NOT NULL,
  "taille_octets" INTEGER NOT NULL,
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "documents_demandes_vendeurs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "inscriptions_en_cours_jeton_hash_key" ON "inscriptions_en_cours"("jeton_hash");
CREATE UNIQUE INDEX "inscriptions_en_cours_email_key" ON "inscriptions_en_cours"("email");
CREATE UNIQUE INDEX "inscriptions_en_cours_telephone_key" ON "inscriptions_en_cours"("telephone");
CREATE UNIQUE INDEX "inscriptions_en_cours_clerk_user_id_key" ON "inscriptions_en_cours"("clerk_user_id");
CREATE INDEX "inscriptions_en_cours_etape_modifie_le_idx" ON "inscriptions_en_cours"("etape", "modifie_le");

CREATE UNIQUE INDEX "codes_verification_inscription_id_canal_key" ON "codes_verification"("inscription_id", "canal");
CREATE INDEX "codes_verification_expire_le_idx" ON "codes_verification"("expire_le");

CREATE UNIQUE INDEX "demandes_vendeurs_utilisateur_id_key" ON "demandes_vendeurs"("utilisateur_id");
CREATE UNIQUE INDEX "demandes_vendeurs_magasin_id_key" ON "demandes_vendeurs"("magasin_id");
CREATE INDEX "demandes_vendeurs_statut_cree_le_idx" ON "demandes_vendeurs"("statut", "cree_le");

CREATE UNIQUE INDEX "documents_demandes_vendeurs_demande_id_cle_stockage_key" ON "documents_demandes_vendeurs"("demande_id", "cle_stockage");
CREATE INDEX "documents_demandes_vendeurs_demande_id_idx" ON "documents_demandes_vendeurs"("demande_id");

ALTER TABLE "codes_verification"
  ADD CONSTRAINT "codes_verification_inscription_id_fkey"
  FOREIGN KEY ("inscription_id") REFERENCES "inscriptions_en_cours"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "demandes_vendeurs"
  ADD CONSTRAINT "demandes_vendeurs_utilisateur_id_fkey"
  FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateurs"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "demandes_vendeurs"
  ADD CONSTRAINT "demandes_vendeurs_magasin_id_fkey"
  FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "documents_demandes_vendeurs"
  ADD CONSTRAINT "documents_demandes_vendeurs_demande_id_fkey"
  FOREIGN KEY ("demande_id") REFERENCES "demandes_vendeurs"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
