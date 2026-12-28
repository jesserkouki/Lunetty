# Store Permission Matrix

The permission codes below are the stable backend catalog in
`backend/src/common/guards/store-permissions.ts`. An action is available only
when the effective permission set contains that exact code. `view` never
implicitly grants a mutation. Owners retain the full catalog. All non-owners
are restricted to inventory, orders, product management, and appointments,
regardless of role, preset, or stored overrides.

| Module | Permission code | API behavior |
|---|---|---|
| Dashboard | `dashboard.view` | Read the store dashboard |
| Dashboard | `dashboard.view_financials` | Include revenue, refunds, payment counts, and trends |
| Inventory | `inventory.view` | List and read store stock |
| Inventory | `inventory.create` | Create stock records |
| Inventory | `inventory.update` | Change reorder thresholds |
| Inventory | `inventory.adjust_stock` | Record stock movements/adjustments |
| Inventory | `inventory.view_history` | Read stock movement history |
| Inventory | `inventory.manage_locations` | Create/update store inventory locations |
| Inventory | `inventory.manage_purchase_orders` | Manage store-scoped suppliers and purchase orders; requires `inventory.view` and the Pro inventory entitlement |
| Inventory | `inventory.view_prescription_data` | View or write store-client prescriptions and eye-specific counter-order or supplier-order snapshots; sensitive and never granted by a default preset |
| Orders | `orders.view` | List and read store orders |
| Orders | `orders.create` | Create a counter order; reserve available stock and leave shortages awaiting supply. Corrective-lens lines also require `inventory.view_prescription_data`; non-corrective products may be sold without a prescription |
| Orders | `orders.accept` | Confirm a paid order |
| Orders | `orders.update_status` | Perform allowed non-cancel status transitions |
| Orders | `orders.cancel` | Cancel an eligible unpaid order |
| Customers | `customers.view` | Read the store-scoped customer list |
| Customers | `customers.view_contact` | Include customer contact details where supported |
| Customers | `customers.view_order_history` | Read a customer's orders from this store |
| Customers | `customers.view_address` | Include delivery address snapshots on store orders |
| Store clients | `clients.read` | Read customer records and store-scoped activity; prescription access also requires `inventory.view_prescription_data` |
| Store clients | `clients.write` | Create, update, import, link, and delete store customer records; prescription changes also require `inventory.view_prescription_data` |
| Employees | `employees.view` | List store memberships |
| Employees | `employees.create` | Create an employee account and active store membership (owner only) |
| Employees | `employees.update` | Change permitted non-owner membership status/role fields |
| Employees | `employees.remove` | Remove eligible non-manager memberships |
| Employees | `employees.manage_permissions` | Read/configure eligible member permission sets, subject to delegation limits |
| Transactions | `transactions.view` | Read sanitized store payment records |
| Transactions | `transactions.view_refunds` | Include refund details and refunded amounts |
| Invoices | `invoices.view` | Read counter invoices, credit notes, and their PDFs |
| Invoices | `invoices.issue` | Issue test or official invoices for eligible counter orders |
| Invoices | `invoices.create_credit_note` | Create full or partial credit notes for issued counter invoices |
| Shop | `shop.view` | Read the managed store profile |
| Shop | `shop.update` | Update supported store profile fields |
| Shop | `shop.manage_products` | Create/update shop product listings and variants |
| Activity | `activity.view_all` | Read store activity for all actors |
| Activity | `activity.view_own` | Read only the authenticated actor's store activity |
| Appointments | `appointments.view` | List store appointments |
| Appointments | `appointments.update` | Make supported appointment status transitions |
| Appointments | `appointments.cancel` | Cancel an eligible appointment |

Unavailable operations such as payment refunds, transaction export, publication
moderation, employee payroll, and customer account editing are intentionally
not represented as permissions because there is no corresponding implemented
API operation.

## Preset starting sets

Presets only initialize the baseline set. The owner can change any permission
after selection; explicit overrides are applied afterward.

| Preset | Starting permissions |
|---|---|
| `read_only` | `inventory.view`, `orders.view`, `appointments.view` |
| `stock_manager` | `inventory.view`, `inventory.create`, `inventory.update`, `inventory.adjust_stock`, `inventory.view_history`, `inventory.manage_locations` |
| `order_manager` | `orders.view`, `orders.create`, `orders.accept`, `orders.update_status`, `inventory.view`, `appointments.view` |
| `customer_service` | `orders.view`, `appointments.view` |
| `custom` | No permissions |

Presets do not grant any dashboard, customer, team, transaction, shop settings,
activity, or subscription permission to a collaborator. Existing non-owner
memberships with no preset remain deny-by-default.

## Owner-only invariants

- Owners have the complete catalog regardless of preset/override rows.
- Fiscal profile, VAT-rate, stamp, and production-validation settings are owner-only.
- Invoice permissions are not included in default presets. An owner may delegate
  invoice viewing, issuing, and credit-note creation individually.
- Only the owner can read or change collaborator permission sets; owners may
  grant only the collaborator allowlist above.
- Employees cannot change their own permission set or access another store's
  membership permission record.
- Only an owner can grant `GERANT`, modify an owner membership, or remove a
  manager. The last active owner cannot be removed.
- A delegated permission manager can assign only permissions currently in
  their own effective set.
