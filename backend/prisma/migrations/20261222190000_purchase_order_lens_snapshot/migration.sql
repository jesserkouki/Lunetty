ALTER TABLE "lignes_commandes_achat"
  ADD COLUMN "lens_snapshot" JSONB,
  ADD COLUMN "customer_order_cancelled_at" TIMESTAMPTZ(6);
