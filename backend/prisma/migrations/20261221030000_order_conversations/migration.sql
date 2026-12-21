CREATE TYPE "ConversationStatus" AS ENUM ('OUVERT', 'FERME');

CREATE TABLE "conversations" (
  "id" UUID NOT NULL,
  "commande_id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "vendeur_id" UUID NOT NULL,
  "statut" "ConversationStatus" NOT NULL DEFAULT 'OUVERT',
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "messages_conversation" (
  "id" UUID NOT NULL,
  "conversation_id" UUID NOT NULL,
  "auteur_id" UUID NOT NULL,
  "contenu" TEXT,
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "messages_conversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pieces_jointes_conversation" (
  "id" UUID NOT NULL,
  "message_id" UUID NOT NULL,
  "nom_fichier" VARCHAR(255) NOT NULL,
  "type_mime" VARCHAR(100) NOT NULL,
  "taille" INTEGER NOT NULL,
  "chemin_stockage" VARCHAR(1024) NOT NULL,
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pieces_jointes_conversation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "conversations_commande_id_key" ON "conversations"("commande_id");
CREATE INDEX "conversations_magasin_id_modifie_le_idx" ON "conversations"("magasin_id", "modifie_le");
CREATE INDEX "conversations_client_id_modifie_le_idx" ON "conversations"("client_id", "modifie_le");
CREATE INDEX "conversations_vendeur_id_modifie_le_idx" ON "conversations"("vendeur_id", "modifie_le");
CREATE INDEX "messages_conversation_conversation_id_cree_le_idx" ON "messages_conversation"("conversation_id", "cree_le");
CREATE INDEX "pieces_jointes_conversation_message_id_idx" ON "pieces_jointes_conversation"("message_id");

ALTER TABLE "conversations"
  ADD CONSTRAINT "conversations_commande_id_fkey" FOREIGN KEY ("commande_id") REFERENCES "commandes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "conversations_magasin_id_fkey" FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "conversations_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "utilisateurs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "conversations_vendeur_id_fkey" FOREIGN KEY ("vendeur_id") REFERENCES "utilisateurs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "messages_conversation"
  ADD CONSTRAINT "messages_conversation_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "messages_conversation_auteur_id_fkey" FOREIGN KEY ("auteur_id") REFERENCES "utilisateurs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pieces_jointes_conversation"
  ADD CONSTRAINT "pieces_jointes_conversation_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages_conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
