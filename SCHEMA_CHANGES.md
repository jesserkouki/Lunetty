# Schema Changes — Optician Backoffice

## Existing models reused

No duplicate business models were added. The backoffice extends the existing
`JournalAudit` (`journaux_audit`) and `MouvementStock` (`mouvements_stock`)
models. It uses existing `MembreMagasin`, `Magasin`, `AnnonceMagasin`,
`Commande`, `HistoriqueStatutCommande`, `Paiement`, `Remboursement`, `Stock`,
and `MouvementStock` relations. Employee permissions extend the existing
`MembreMagasin` membership rather than creating duplicate users or roles.

## Additive migration

`backend/prisma/migrations/20261201120000_backoffice_audit_fields/migration.sql`
adds:

- `actor_identity`, `description`, `before_values`, `after_values`, and
  `reason` to `journaux_audit`.
- An `(action, cree_le)` index for filtered historical queries.
- `quantity_before`, `quantity_after`, `reserved_before`, and `reserved_after`
  to `mouvements_stock`.
- A database trigger that prevents audit-event updates and deletes in ordinary
  application operations. It permits only a user foreign-key `actor_id` to be
  nulled by the existing `ON DELETE SET NULL` relationship; all snapshot fields
  remain immutable.

All additions are nullable or have no effect on existing records. Existing
audit and movement rows remain unchanged; old quantity snapshots are unknown
and intentionally are not backfilled with invented values.

## Membership permissions migration

`backend/prisma/migrations/20261202120000_member_permissions/migration.sql`
adds nullable preset and modifier metadata columns to `adhesions_magasins` and
creates `permissions_membres_magasins`. Each row stores a unique,
store-membership-scoped permission code and an explicit allow/deny boolean.
The table has a cascading relation to the membership, a unique
`(membre_magasin_id, code)` constraint, and a code lookup index.

Permission changes update the membership preset/modified-by/time fields,
replace its current overrides, and append a before/after `JournalAudit` event
in the same transaction. The audit event is the durable permission-change
history; deleting a membership removes its current overrides but does not
delete historical audit entries.

The migration was applied to the configured PostgreSQL database after creating
a fresh custom-format `pg_dump` backup. Existing memberships were not assigned
permissions automatically: the owner role remains full access, while all
non-owner memberships with no preset are deny-by-default until configured.

## Employee temporary-password migration

`backend/prisma/migrations/20261203120000_employee_account_password_change/migration.sql`
adds `must_change_password` to `utilisateurs`, defaulting to `false` for all
existing accounts. Newly owner-created employee accounts set it to `true`;
the authentication guard restricts those accounts to reading their profile
and changing the temporary password until that change is complete.
This additive migration was applied after creating a fresh custom-format
database backup.

## Store seller entitlements migration

`backend/prisma/migrations/20261221050000_store_seller_entitlements/migration.sql`
adds the selected seller offer ID and price/feature snapshot to `magasins`,
and adds `ai_assistant_enabled` to `adhesions_magasins` with a default of
`false`. Existing store subscriptions are backfilled from the earliest active
owner membership's user-level offer. New store creation copies the owner's
current offer snapshot; store feature checks now read the store snapshot.

The user-level offer fields remain for registration and compatibility. The
legacy account-level offer selection updates each active store owned by that
account; the store-specific `PUT /auth/stores/:storeId/seller-offer` endpoint
allows an owner to select a plan for one store. The membership AI flag stores
the owner-controlled per-collaborator setting, which is enforced by the
assistant API. Collaborator responses contain only feature booleans, not
pricing or offer snapshots.

This migration has not yet been applied to a database. Apply it only in a
backed-up test environment before deployment.

## Supplier purchase orders migration

`backend/prisma/migrations/20261222180000_supplier_purchase_orders/migration.sql`
is additive. It adds the `AWAITING_SUPPLY` customer-order status and a
`quantity_to_supply` field for counter-order lines, then creates
store-scoped supplier, purchase-order, purchase-line, and receipt tables.
Purchase lines may link to an existing stock item and an optional counter-order
line; receipts have a per-order idempotency key.

Existing product, order, and stock values are not recalculated or deleted.
Creating or sending a purchase order does not change stock. Reception runs
through `StockService` in the same transaction that updates received
quantities; customer-order quantities are reserved only after reception.
This migration has not been applied to a database. Validate and apply it only
to a backed-up test database before deployment.

## Purchase-order cancellation and lens snapshots

`backend/prisma/migrations/20261222190000_purchase_order_lens_snapshot/migration.sql`
is additive. It adds a nullable JSONB lens-characteristics snapshot and a
nullable customer-order-cancelled timestamp to purchase-order lines. Existing
purchase-order rows remain unchanged.

The original snapshot stores the ordered pair's design, treatment, and
eye-specific sphere, cylinder, axis, and addition. Existing rows retain these
values. New rows keep only medical correction in that snapshot and store
technical options separately as described below. When linked to a counter-order
line, the correction is copied from that line; otherwise an authorized user may
enter the ordered values. Explicit per-eye correction overrides are merged with
the linked prescription, preserving unedited eye values. The snapshot is immutable
after the supplier order is sent because only draft purchase orders can be edited. The
`inventory.view_prescription_data` permission is explicit, sensitive, and not
included in any default collaborator preset; API responses omit snapshots for
users without it.

Cancelling a linked customer order stamps the related purchase-order line but
does not cancel the supplier order. Reception continues through `StockService`
and does not reserve the received quantity for a cancelled customer order.
This migration has not been applied to a database.

## Counter-sale prescriptions migration

`backend/prisma/migrations/20261222200000_counter_sale_prescriptions/migration.sql`
is additive. It adds a 12-month default prescription-warning period to each
store, an optional prescription reference and frozen prescription JSON snapshot
to counter orders, and a frozen lens-characteristics snapshot to each order
line. Deleting a prescription clears only the relation; the order snapshot is
retained.

The order snapshot contains the structured eye values and prescription dates,
not the source document or free-text notes. A warning confirmation for an old,
expired, or undated prescription is recorded in `journaux_audit` with the
confirming actor and event timestamp. Only an owner can configure the warning
period. Corrective-lens lines copy only the selected prescription correction
into their own frozen snapshot; linked supplier-order lines reuse this
correction and cannot override it. Design and treatment are stored in the
separate per-eye technical-options field described below. Legacy linked orders without a snapshot retain the
pre-existing fallback behavior.

A client-brought frame is represented as an order line with no stock relation,
a manually entered price, and a frozen origin marker. It creates no stock
reservation or movement. The new route and fields are for counter sales only;
online-sale behavior is unchanged. This migration has not been applied to any
database.

## Per-eye lens technical options

`backend/prisma/migrations/20261223002000_per_eye_lens_technical_options/migration.sql`
is additive. It adds separate nullable JSONB technical-option fields to counter
order lines and supplier purchase lines. Existing design and treatment values
are copied into both eye entries; the original lens snapshots are left intact.

New counter-order lens snapshots contain the frozen medical correction only.
Technical options (design, treatment, material, and refractive index) are stored
separately per eye. Supplier-order drafts inherit options from the counter-order
line when present and allow per-eye changes until the supplier order is sent.
The medical correction remains unchanged, and prescription access continues to
require `inventory.view_prescription_data`; technical options are not treated as
health data. This migration has not been applied to any database.

## Counter invoicing migration

`backend/prisma/migrations/20261223010000_counter_invoicing/migration.sql`
is additive. It tags new counter orders separately from online orders, stores
their configurable VAT/timbre snapshots, and creates store-scoped fiscal
profiles, VAT rates, independent TEST/official sequences, immutable invoices,
payment snapshots, and full/partial credit notes.

Invoice issuance is an explicit handover action. Incomplete fiscal profiles or
missing rates block issuance; until the owner records accountant validation,
the PDF is marked TEST and uses a separate sequence. New counter orders created
without fiscal configuration carry a `NON_FACTURABLE` marker. After configuration,
the owner can preview and explicitly confirm a regularization; the agreed TTC
and payments remain unchanged, and any configured stamp is absorbed by the
store within that TTC. Historical orders without this marker are never
recalculated and must be handled outside Lunetty. Regularization uses the
existing JSON tax snapshots and does not require another schema migration.
Issued documents and their lines are protected against update and deletion;
corrections are represented by credit notes. PDF/JSON invoice data excludes
prescription and other medical details. El Fatoora/TEIF is not implemented.

This migration has not been applied to a database. Apply it only to an
explicitly named, backed-up test database before deployment.

## Invoice preview and one-per-order enforcement

`backend/prisma/migrations/20261223030000_invoice_single_per_order_and_discounts/migration.sql`
adds an optional client fiscal identifier and a frozen discount amount to
counter-invoice lines. It also tightens invoice uniqueness from one invoice per
order and mode to one invoice per order across TEST and OFFICIAL modes.

The migration checks for existing cross-mode duplicates before making changes.
If any are found, it stops without deleting or rewriting invoice records; those
documents must be reconciled before retrying. Client fiscal identifiers remain
optional until the accountant confirms whether they are required. No VAT rate
or stamp amount is introduced by this migration. It has not been applied to a
database.

## Migration safety

- Existing migrations, including the historical French-translation migration,
  are not modified or rerun.
- No table is dropped, truncated, reset, or recreated.
- The migrations added for supplier purchases, counter-sale prescriptions,
  counter invoicing, and invoice-preview/uniqueness enforcement have not been
  applied to any database. Do not use `prisma migrate reset` or `db push`.
- Schema formatting, validation, and Prisma Client generation are part of the
  verification workflow.

## Retention and backup strategy

Audit history has no automatic expiration. Application cleanup should exclude
`journaux_audit` and its actor snapshot. Use encrypted, least-privilege
PostgreSQL backups with copies outside the database host, and routinely test
restore/PITR procedures. Operators should define retention duration and backup
frequency according to applicable legal and business requirements. Automated
backup scheduling is not configured in this repository.
