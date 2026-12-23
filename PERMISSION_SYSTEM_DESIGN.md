# Store Permission System Design

## Data model

- `MembreMagasin.permission_preset` stores a stable starting preset for that
  specific membership/store.
- `PermissionMembreMagasin` stores individual `{ code, autorise }` overrides,
  unique per membership and permission code.
- Permission definitions and the preset catalog are code-owned constants in
  `backend/src/common/guards/store-permissions.ts`; this avoids seeding a second
  permission catalog table and keeps codes version-controlled.
- `permissions_updated_at` and `permissions_updated_by` identify the last
  permission change. Permission override rows also record their updater and
  timestamps.
- Seller offer snapshots and feature entitlements are stored on `Magasin`;
  membership-level `ai_assistant_enabled` is a separate per-collaborator
  setting, defaulting to disabled.
- Each permission change replaces current overrides and writes a before/after
  snapshot to append-only `JournalAudit` inside one database transaction.

## Resolution order

### Dashboard permission compatibility (temporary)

- `dashboard.view_financials` is a temporary compatibility alias. Effective
  resolution expands it to `dashboard.view_revenue` and `dashboard.view_finance`.
- The alias is scheduled for removal after all stored/consumed permissions have
  moved to the two explicit dashboard financial codes.
- The additive migration adds `dashboard.view_orders`,
  `dashboard.view_stock`, `dashboard.view_customers`, and
  `dashboard.view_revenue`/`dashboard.view_finance` when the corresponding
  legacy effective source exists: `orders.view`, `inventory.view`,
  `clients.read`, or the financial alias.
- Migration never removes legacy codes or existing rows and never replaces
  individual overrides. Existing positive/negative overrides remain authoritative
  for their code. If a new derived code already has an override, that override
  wins and the additive insert is skipped.
- New collaborator records continue to use their existing preset behavior, but
  the `read_only` preset includes dashboard view plus the default dashboard
  blocks `dashboard.view_orders` and `dashboard.view_stock`. Other read-only
  module permissions are unchanged for compatibility.

1. The request must have an active membership matching both authenticated user
   and requested store. Membership roles in JWT or browser state are not used
   to authorize a request.
2. `PROPRIETAIRE` receives the complete current catalog as an explicit owner
   invariant.
3. Every non-owner begins with the selected preset's permission set. A missing
   or invalid preset begins with an empty set.
4. Each stored override is applied last: `autorise=true` adds that code;
   `autorise=false` removes that code.
5. Unknown codes are ignored during resolution and rejected when submitted.
   Missing permissions are denied.
6. Permission resolution is fetched on every authorized request. There is no
   permission cache or JWT permission claim, so revocation applies to the next
   API request.
7. The effective set for every non-owner is then restricted to inventory,
   orders, product management, and appointments. Sensitive codes cannot be
   granted by presets, stored overrides, or direct API input.

Roles provide labels and owner-protected membership operations only; manager,
optician, and employee roles do not imply business permissions. Presets are
starting configurations, not permanent role inheritance.

## Delegation and membership protections

- Owners can assign only the collaborator allowlist: inventory, orders,
  product management, and appointments.
- Owner-created employee accounts, active memberships, selected presets,
  individual overrides, and audit events are committed transactionally.
- Temporary-password accounts are restricted by the backend to profile reads
  and password change until the employee sets a private password.
- Only the owner can view or update collaborator permissions, activate the
  assistant for a collaborator, reset collaborator access, and manage
  memberships.
- Managers cannot grant the `GERANT` role. Only the owner can assign that role
  or manage a manager's membership.
- Membership operations prevent self role/status edits except accepting an
  existing invitation. Employees cannot set themselves as owner.
- Owner removal is serialized by a store-row lock and rejected if it would
  leave no active owner.
- Membership and resource reads include the requested `storeId`; caller
  permission for one store has no effect in another store.

## Enforcement points

`StoreAuthorizationService` is the shared permission resolver and guard helper.
Domain services require exact codes for inventory, orders, customers, shop,
memberships, payments, appointments, activity, and dashboard operations. The
owner-only offer endpoint returns pricing details; `employee/me` returns only
boolean store feature flags and the collaborator's assistant toggle.
Resource queries remain store-scoped after permission checks. Sensitive
delivery addresses, appointment contact details, refund details, dashboard
financials, and own-vs-all activity are separately gated.

## Migration and compatibility

Migration `20261202120000_member_permissions` only adds nullable membership
metadata and a new permission override table with a cascading membership FK.
It preserves existing roles, memberships, and business rows. Existing non-owner
memberships receive no implicit access; an owner must assign a preset or
permissions.

See [SCHEMA_CHANGES.md](./SCHEMA_CHANGES.md) for migration detail and
[PERMISSIONS_MATRIX.md](./PERMISSIONS_MATRIX.md) for all currently supported
permission codes.
