CREATE TABLE "produits_vitrine" (
    "id" UUID NOT NULL,
    "magasin_id" UUID NOT NULL,
    "cree_par_id" UUID NOT NULL,
    "titre" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "categorie" VARCHAR(100) NOT NULL,
    "couleur" VARCHAR(80),
    "etat" VARCHAR(40) NOT NULL,
    "prix" DECIMAL(12,3) NOT NULL,
    "prix_initial" DECIMAL(12,3),
    "devise" CHAR(3) NOT NULL DEFAULT 'TND',
    "publie_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "produits_vitrine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "medias_produits_vitrine" (
    "id" UUID NOT NULL,
    "produit_id" UUID NOT NULL,
    "storage_key" VARCHAR(1024) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "ordre" INTEGER NOT NULL,
    "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "medias_produits_vitrine_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "produits_vitrine_magasin_id_publie_le_idx"
ON "produits_vitrine"("magasin_id", "publie_le");

CREATE UNIQUE INDEX "medias_produits_vitrine_produit_id_ordre_key"
ON "medias_produits_vitrine"("produit_id", "ordre");

CREATE INDEX "medias_produits_vitrine_produit_id_idx"
ON "medias_produits_vitrine"("produit_id");

ALTER TABLE "produits_vitrine"
ADD CONSTRAINT "produits_vitrine_magasin_id_fkey"
FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "produits_vitrine"
ADD CONSTRAINT "produits_vitrine_cree_par_id_fkey"
FOREIGN KEY ("cree_par_id") REFERENCES "utilisateurs"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "medias_produits_vitrine"
ADD CONSTRAINT "medias_produits_vitrine_produit_id_fkey"
FOREIGN KEY ("produit_id") REFERENCES "produits_vitrine"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
