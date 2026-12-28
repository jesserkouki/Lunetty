CREATE TYPE "SalesChannel" AS ENUM ('EN_LIGNE', 'COMPTOIR');
CREATE TYPE "FiscalDocumentMode" AS ENUM ('TEST', 'OFFICIEL');
CREATE TYPE "FiscalDocumentSequenceType" AS ENUM ('FACTURE', 'AVOIR');

ALTER TABLE "commandes"
ADD COLUMN "sales_channel" "SalesChannel" NOT NULL DEFAULT 'EN_LIGNE',
ADD COLUMN "fiscal_stamp_total" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN "tax_breakdown_snapshot" JSONB;

ALTER TABLE "articles_commande"
ADD COLUMN "tax_snapshot" JSONB;

CREATE TABLE "store_billing_profiles" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "raison_sociale" VARCHAR(200) NOT NULL,
  "adresse_fiscale" VARCHAR(500) NOT NULL,
  "identifiant_fiscal" VARCHAR(100),
  "registre_commerce" VARCHAR(100),
  "telephone" VARCHAR(30),
  "email" VARCHAR(255),
  "format_numero_facture" VARCHAR(80) NOT NULL DEFAULT 'FAC-{YEAR}-{SEQ}',
  "format_numero_avoir" VARCHAR(80) NOT NULL DEFAULT 'AV-{YEAR}-{SEQ}',
  "montant_timbre" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "timbre_a_rendre_avoir" BOOLEAN,
  "configuration_validee_le" TIMESTAMPTZ(6),
  "configuration_validee_par_id" UUID,
  "version" INTEGER NOT NULL DEFAULT 1,
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "store_billing_profiles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_billing_profiles_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "store_billing_profiles_magasin_id_key"
ON "store_billing_profiles"("magasin_id");

CREATE TABLE "store_vat_rates" (
  "id" UUID NOT NULL,
  "profil_id" UUID NOT NULL,
  "categorie" "InventoryItemType" NOT NULL,
  "taux" DECIMAL(5,3) NOT NULL,
  "effectif_le" DATE NOT NULL,
  "termine_le" DATE,
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "store_vat_rates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_vat_rates_profil_id_fkey"
    FOREIGN KEY ("profil_id") REFERENCES "store_billing_profiles"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "store_vat_rates_profil_id_categorie_effectif_le_key"
ON "store_vat_rates"("profil_id", "categorie", "effectif_le");
CREATE INDEX "store_vat_rates_profil_id_categorie_effectif_le_idx"
ON "store_vat_rates"("profil_id", "categorie", "effectif_le");

CREATE TABLE "fiscal_document_sequences" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "type_document" "FiscalDocumentSequenceType" NOT NULL,
  "mode" "FiscalDocumentMode" NOT NULL,
  "dernier_numero" INTEGER NOT NULL DEFAULT 0,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "fiscal_document_sequences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fiscal_document_sequences_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "fiscal_document_sequences_magasin_id_type_document_mode_key"
ON "fiscal_document_sequences"("magasin_id", "type_document", "mode");

CREATE TABLE "counter_invoices" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "commande_id" UUID NOT NULL,
  "mode" "FiscalDocumentMode" NOT NULL,
  "numero" VARCHAR(100) NOT NULL,
  "numero_sequence" INTEGER NOT NULL,
  "devise" CHAR(3) NOT NULL DEFAULT 'TND',
  "emise_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "total_ht" DECIMAL(12,3) NOT NULL,
  "total_tva" DECIMAL(12,3) NOT NULL,
  "total_timbre" DECIMAL(12,3) NOT NULL,
  "total_ttc" DECIMAL(12,3) NOT NULL,
  "montant_encaisse" DECIMAL(12,3) NOT NULL,
  "reste_a_payer" DECIMAL(12,3) NOT NULL,
  "boutique_snapshot" JSONB NOT NULL,
  "client_snapshot" JSONB NOT NULL,
  "taxes_snapshot" JSONB NOT NULL,
  "configuration_version" INTEGER NOT NULL,
  "pdf_bytes" BYTEA,
  "pdf_sha256" CHAR(64),
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "counter_invoices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "counter_invoices_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "counter_invoices_commande_id_fkey"
    FOREIGN KEY ("commande_id") REFERENCES "commandes"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "counter_invoices_magasin_id_numero_key"
ON "counter_invoices"("magasin_id", "numero");
CREATE UNIQUE INDEX "counter_invoices_magasin_id_mode_numero_sequence_key"
ON "counter_invoices"("magasin_id", "mode", "numero_sequence");
CREATE UNIQUE INDEX "counter_invoices_commande_id_mode_key"
ON "counter_invoices"("commande_id", "mode");
CREATE INDEX "counter_invoices_magasin_id_emise_le_idx"
ON "counter_invoices"("magasin_id", "emise_le");

CREATE TABLE "counter_invoice_lines" (
  "id" UUID NOT NULL,
  "facture_id" UUID NOT NULL,
  "article_commande_id" UUID,
  "ordre" INTEGER NOT NULL,
  "description" VARCHAR(500) NOT NULL,
  "categorie" "InventoryItemType" NOT NULL,
  "quantite" INTEGER NOT NULL,
  "prix_unitaire_ttc" DECIMAL(12,3) NOT NULL,
  "total_ht" DECIMAL(12,3) NOT NULL,
  "taux_tva" DECIMAL(5,3) NOT NULL,
  "total_tva" DECIMAL(12,3) NOT NULL,
  "total_ttc" DECIMAL(12,3) NOT NULL,
  CONSTRAINT "counter_invoice_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "counter_invoice_lines_facture_id_fkey"
    FOREIGN KEY ("facture_id") REFERENCES "counter_invoices"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "counter_invoice_lines_facture_id_ordre_key"
ON "counter_invoice_lines"("facture_id", "ordre");
CREATE INDEX "counter_invoice_lines_article_commande_id_idx"
ON "counter_invoice_lines"("article_commande_id");

CREATE TABLE "counter_invoice_payments" (
  "id" UUID NOT NULL,
  "facture_id" UUID NOT NULL,
  "paiement_id" UUID NOT NULL,
  "montant_inclus" DECIMAL(12,3) NOT NULL,
  "paye_le" TIMESTAMPTZ(6),
  "mode_encaissement" "CashPaymentMethod",
  CONSTRAINT "counter_invoice_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "counter_invoice_payments_facture_id_fkey"
    FOREIGN KEY ("facture_id") REFERENCES "counter_invoices"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "counter_invoice_payments_paiement_id_fkey"
    FOREIGN KEY ("paiement_id") REFERENCES "paiements"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "counter_invoice_payments_facture_id_paiement_id_key"
ON "counter_invoice_payments"("facture_id", "paiement_id");

CREATE TABLE "counter_credit_notes" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "facture_id" UUID NOT NULL,
  "remboursement_id" UUID,
  "mode" "FiscalDocumentMode" NOT NULL,
  "numero" VARCHAR(100) NOT NULL,
  "numero_sequence" INTEGER NOT NULL,
  "devise" CHAR(3) NOT NULL DEFAULT 'TND',
  "motif" VARCHAR(500) NOT NULL,
  "emis_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "total_ht" DECIMAL(12,3) NOT NULL,
  "total_tva" DECIMAL(12,3) NOT NULL,
  "total_timbre" DECIMAL(12,3) NOT NULL,
  "total_ttc" DECIMAL(12,3) NOT NULL,
  "boutique_snapshot" JSONB NOT NULL,
  "client_snapshot" JSONB NOT NULL,
  "taxes_snapshot" JSONB NOT NULL,
  "pdf_bytes" BYTEA,
  "pdf_sha256" CHAR(64),
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "counter_credit_notes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "counter_credit_notes_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "counter_credit_notes_facture_id_fkey"
    FOREIGN KEY ("facture_id") REFERENCES "counter_invoices"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "counter_credit_notes_remboursement_id_fkey"
    FOREIGN KEY ("remboursement_id") REFERENCES "remboursements"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "counter_credit_notes_magasin_id_numero_key"
ON "counter_credit_notes"("magasin_id", "numero");
CREATE UNIQUE INDEX "counter_credit_notes_magasin_id_mode_numero_sequence_key"
ON "counter_credit_notes"("magasin_id", "mode", "numero_sequence");
CREATE UNIQUE INDEX "counter_credit_notes_remboursement_id_key"
ON "counter_credit_notes"("remboursement_id");
CREATE INDEX "counter_credit_notes_facture_id_emis_le_idx"
ON "counter_credit_notes"("facture_id", "emis_le");

CREATE TABLE "counter_credit_note_lines" (
  "id" UUID NOT NULL,
  "avoir_id" UUID NOT NULL,
  "facture_ligne_id" UUID,
  "ordre" INTEGER NOT NULL,
  "description" VARCHAR(500) NOT NULL,
  "categorie" "InventoryItemType" NOT NULL,
  "quantite" INTEGER NOT NULL,
  "total_ht" DECIMAL(12,3) NOT NULL,
  "taux_tva" DECIMAL(5,3) NOT NULL,
  "total_tva" DECIMAL(12,3) NOT NULL,
  "total_ttc" DECIMAL(12,3) NOT NULL,
  CONSTRAINT "counter_credit_note_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "counter_credit_note_lines_avoir_id_fkey"
    FOREIGN KEY ("avoir_id") REFERENCES "counter_credit_notes"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "counter_credit_note_lines_facture_ligne_id_fkey"
    FOREIGN KEY ("facture_ligne_id") REFERENCES "counter_invoice_lines"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "counter_credit_note_lines_avoir_id_ordre_key"
ON "counter_credit_note_lines"("avoir_id", "ordre");
CREATE INDEX "counter_credit_note_lines_facture_ligne_id_idx"
ON "counter_credit_note_lines"("facture_ligne_id");

CREATE FUNCTION "prevent_issued_fiscal_document_mutation"()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Issued fiscal documents are immutable; create a credit note instead.'
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "counter_invoices_immutable"
BEFORE UPDATE OR DELETE ON "counter_invoices"
FOR EACH ROW EXECUTE FUNCTION "prevent_issued_fiscal_document_mutation"();
CREATE TRIGGER "counter_invoice_lines_immutable"
BEFORE UPDATE OR DELETE ON "counter_invoice_lines"
FOR EACH ROW EXECUTE FUNCTION "prevent_issued_fiscal_document_mutation"();
CREATE TRIGGER "counter_invoice_payments_immutable"
BEFORE UPDATE OR DELETE ON "counter_invoice_payments"
FOR EACH ROW EXECUTE FUNCTION "prevent_issued_fiscal_document_mutation"();
CREATE TRIGGER "counter_credit_notes_immutable"
BEFORE UPDATE OR DELETE ON "counter_credit_notes"
FOR EACH ROW EXECUTE FUNCTION "prevent_issued_fiscal_document_mutation"();
CREATE TRIGGER "counter_credit_note_lines_immutable"
BEFORE UPDATE OR DELETE ON "counter_credit_note_lines"
FOR EACH ROW EXECUTE FUNCTION "prevent_issued_fiscal_document_mutation"();
