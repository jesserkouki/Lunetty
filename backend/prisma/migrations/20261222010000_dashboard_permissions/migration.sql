-- Additive dashboard permission migration.
-- Individual overrides take precedence: existing rows are never replaced.
WITH mappings(source_code, target_code) AS (
  VALUES
    ('orders.view', 'dashboard.view_orders'),
    ('orders.view', 'dashboard.view'),
    ('inventory.view', 'dashboard.view_stock'),
    ('inventory.view', 'dashboard.view'),
    ('clients.read', 'dashboard.view_customers'),
    ('clients.read', 'dashboard.view'),
    ('dashboard.view_financials', 'dashboard.view_revenue'),
    ('dashboard.view_financials', 'dashboard.view_finance'),
    ('dashboard.view_financials', 'dashboard.view')
),
derived AS (
  SELECT
    m.id AS member_id,
    mapping.target_code,
    m.permissions_updated_by
  FROM adhesions_magasins m
  CROSS JOIN mappings mapping
  LEFT JOIN permissions_membres_magasins source_permission
    ON source_permission.membre_magasin_id = m.id
   AND source_permission.code = mapping.source_code
  WHERE m.role <> 'OWNER'
    AND COALESCE(
      source_permission.autorise,
      CASE mapping.source_code
        WHEN 'orders.view' THEN m.permission_preset IN ('read_only', 'order_manager', 'customer_service')
        WHEN 'inventory.view' THEN m.permission_preset IN ('read_only', 'stock_manager', 'order_manager')
        WHEN 'clients.read' THEN FALSE
        WHEN 'dashboard.view_financials' THEN FALSE
        ELSE FALSE
      END
    )
)
INSERT INTO permissions_membres_magasins (
  id,
  membre_magasin_id,
  code,
  autorise,
  modifie_par,
  cree_le,
  modifie_le
)
SELECT
  md5(member_id::text || target_code)::uuid,
  member_id,
  target_code,
  TRUE,
  permissions_updated_by,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM derived
ON CONFLICT (membre_magasin_id, code) DO NOTHING;
