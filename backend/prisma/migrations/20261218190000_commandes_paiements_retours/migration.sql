CREATE TYPE "CashPaymentMethod" AS ENUM ('ESPECES', 'CARTE', 'CHEQUE', 'VIREMENT');

ALTER TABLE "paiements"
ADD COLUMN "payment_method" "CashPaymentMethod";

ALTER TABLE "remboursements"
ADD COLUMN "idempotency_key" VARCHAR(180);

CREATE UNIQUE INDEX "remboursements_idempotency_key_key"
ON "remboursements"("idempotency_key");

CREATE TABLE "lignes_retour_remboursement" (
    "id" UUID NOT NULL,
    "remboursement_id" UUID NOT NULL,
    "article_commande_id" UUID NOT NULL,
    "quantite" INTEGER NOT NULL,
    "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "lignes_retour_remboursement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "lignes_retour_remboursement_quantite_check" CHECK ("quantite" > 0)
);

CREATE INDEX "lignes_retour_remboursement_article_commande_id_idx"
ON "lignes_retour_remboursement"("article_commande_id");

CREATE UNIQUE INDEX "lignes_retour_remboursement_remboursement_id_article_comman_key"
ON "lignes_retour_remboursement"("remboursement_id", "article_commande_id");

ALTER TABLE "lignes_retour_remboursement"
ADD CONSTRAINT "lignes_retour_remboursement_remboursement_id_fkey"
FOREIGN KEY ("remboursement_id") REFERENCES "remboursements"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lignes_retour_remboursement"
ADD CONSTRAINT "lignes_retour_remboursement_article_commande_id_fkey"
FOREIGN KEY ("article_commande_id") REFERENCES "articles_commande"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
