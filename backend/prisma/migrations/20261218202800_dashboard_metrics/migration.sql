CREATE INDEX "clients_magasins_magasin_id_cree_le_idx"
ON "clients_magasins"("magasin_id", "cree_le");

CREATE INDEX "commandes_magasin_id_cree_le_idx"
ON "commandes"("magasin_id", "cree_le");

CREATE INDEX "mouvements_stock_inventory_id_type_reference_cree_le_idx"
ON "mouvements_stock"("inventory_id", "type", "reference", "cree_le");

CREATE INDEX "paiements_order_id_status_paid_at_idx"
ON "paiements"("order_id", "status", "paid_at");

CREATE INDEX "remboursements_status_processed_at_idx"
ON "remboursements"("status", "processed_at");

CREATE INDEX "stocks_location_id_quantity_on_hand_quantity_reserved_reord_idx"
ON "stocks"("location_id", "quantity_on_hand", "quantity_reserved", "reorder_level");
