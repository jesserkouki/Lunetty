DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "counter_invoices"
    GROUP BY "commande_id"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Cannot enforce one invoice per order: duplicate counter invoices already exist. Reconcile them before applying this migration.';
  END IF;
END;
$$;

ALTER TABLE "clients_magasins"
ADD COLUMN "identifiant_fiscal" VARCHAR(100);

ALTER TABLE "counter_invoice_lines"
ADD COLUMN "discount_amount" DECIMAL(12,3) NOT NULL DEFAULT 0;

DROP INDEX "counter_invoices_commande_id_mode_key";
CREATE UNIQUE INDEX "counter_invoices_commande_id_key"
ON "counter_invoices"("commande_id");
