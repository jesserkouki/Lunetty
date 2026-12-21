-- AlterTable
ALTER TABLE "articles_commande" ADD COLUMN     "stock_id" UUID;

-- AlterTable
ALTER TABLE "mouvements_stock" ADD COLUMN     "unit_cost" DECIMAL(12,3);

-- AlterTable
ALTER TABLE "stocks" ADD COLUMN     "purchase_price" DECIMAL(12,3);

-- Add stock quantity invariants
ALTER TABLE "stocks" ADD CONSTRAINT "stocks_quantity_on_hand_nonnegative_check"
  CHECK ("quantity_on_hand" >= 0);
ALTER TABLE "stocks" ADD CONSTRAINT "stocks_quantity_reserved_nonnegative_check"
  CHECK ("quantity_reserved" >= 0);
ALTER TABLE "stocks" ADD CONSTRAINT "stocks_quantity_reserved_lte_on_hand_check"
  CHECK ("quantity_reserved" <= "quantity_on_hand");

-- CreateIndex
CREATE INDEX "articles_commande_stock_id_idx" ON "articles_commande"("stock_id");

-- CreateIndex
CREATE INDEX "mouvements_stock_type_cree_le_idx" ON "mouvements_stock"("type", "cree_le");

-- CreateIndex
CREATE INDEX "paiements_status_paid_at_idx" ON "paiements"("status", "paid_at");

-- AddForeignKey
ALTER TABLE "articles_commande" ADD CONSTRAINT "articles_commande_stock_id_fkey" FOREIGN KEY ("stock_id") REFERENCES "stocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
