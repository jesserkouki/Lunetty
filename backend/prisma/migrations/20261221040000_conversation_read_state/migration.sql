ALTER TABLE "conversations"
  ADD COLUMN "client_lu_le" TIMESTAMPTZ(6),
  ADD COLUMN "vendeur_lu_le" TIMESTAMPTZ(6);
