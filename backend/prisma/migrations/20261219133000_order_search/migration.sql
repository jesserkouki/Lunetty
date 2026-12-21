CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION public.normalize_order_search(input TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT LOWER(public.unaccent('public.unaccent'::regdictionary, COALESCE(input, '')));
$$;

CREATE OR REPLACE FUNCTION public.normalize_order_phone(input TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT CASE
    WHEN LEFT(digits, 5) = '00216' THEN SUBSTRING(digits FROM 6)
    WHEN LEFT(digits, 3) = '216' AND LENGTH(digits) > 8 THEN SUBSTRING(digits FROM 4)
    ELSE digits
  END
  FROM (
    SELECT REGEXP_REPLACE(COALESCE(input, ''), '[^0-9]', '', 'g') AS digits
  ) normalized;
$$;

CREATE INDEX "commandes_order_number_search_trgm_idx"
  ON "commandes" USING GIN (public.normalize_order_search("order_number") gin_trgm_ops);
CREATE INDEX "commandes_store_grand_total_idx"
  ON "commandes" ("magasin_id", "grand_total");

CREATE INDEX "utilisateurs_first_name_search_trgm_idx"
  ON "utilisateurs" USING GIN (public.normalize_order_search("prenom") gin_trgm_ops);
CREATE INDEX "utilisateurs_last_name_search_trgm_idx"
  ON "utilisateurs" USING GIN (public.normalize_order_search("nom_famille") gin_trgm_ops);
CREATE INDEX "utilisateurs_email_search_trgm_idx"
  ON "utilisateurs" USING GIN (public.normalize_order_search("email") gin_trgm_ops);
CREATE INDEX "utilisateurs_phone_search_trgm_idx"
  ON "utilisateurs" USING GIN (public.normalize_order_phone("phone") gin_trgm_ops);

CREATE INDEX "clients_magasins_first_name_search_trgm_idx"
  ON "clients_magasins" USING GIN (public.normalize_order_search("prenom") gin_trgm_ops);
CREATE INDEX "clients_magasins_last_name_search_trgm_idx"
  ON "clients_magasins" USING GIN (public.normalize_order_search("nom") gin_trgm_ops);
CREATE INDEX "clients_magasins_email_search_trgm_idx"
  ON "clients_magasins" USING GIN (public.normalize_order_search("email") gin_trgm_ops);
CREATE INDEX "clients_magasins_phone_search_trgm_idx"
  ON "clients_magasins" USING GIN (public.normalize_order_phone("telephone") gin_trgm_ops);

CREATE INDEX "articles_order_product_name_search_trgm_idx"
  ON "articles_commande" USING GIN (public.normalize_order_search("instantane_nom_produit") gin_trgm_ops);
CREATE INDEX "articles_order_reference_search_trgm_idx"
  ON "articles_commande" USING GIN (public.normalize_order_search("sku_snapshot") gin_trgm_ops);
