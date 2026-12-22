# Lunetty API

## Base URL and conventions

Business endpoints use `/api/v1`. Swagger UI is available at
`/api/docs`; the OpenAPI JSON is at `/api/docs-json`.

List endpoints use `page` (1-based) and `limit` (1–100), and return
`{ "data": [], "meta": { "page", "limit", "total", "totalPages" } }`.
DTO validation rejects unknown fields, transforms query values, and rejects
invalid UUIDs at route boundaries.

## Implemented endpoints

### Users

- `GET /api/v1/users` — paginated public active profiles.
- `GET /api/v1/users/:id` — public profile fields only.
- `GET /api/v1/users/me` — authenticated private profile.
- `PATCH /api/v1/users/me` and `PATCH /api/v1/users/me/profile` — allow-listed
  profile updates.
- `DELETE /api/v1/users/me` — soft-deactivate the authenticated account.
- `GET /api/v1/users/:id/followers` and `/following` — authenticated,
  paginated safe profile lists.
- `POST|DELETE /api/v1/users/:id/follow` — follow or unfollow a public user;
  self-follow and duplicate follow operations are rejected.

### Client and optician profiles

- `GET|PATCH /api/v1/clients/me` — get or create/update the authenticated
  user's client profile.
- `GET|PATCH /api/v1/opticians/me` — get or create/update an optician profile;

  the user must have an active OPTICIEN membership in a store.

  the user must have an active owner or OPTICIEN membership in a store. Reading
  the client profile provisions an empty profile when one does not exist.


### Addresses

- `GET|POST /api/v1/users/me/addresses` — list or create an authenticated
  user's address.
- `GET|PATCH|DELETE /api/v1/users/me/addresses/:addressId` — read, update, or
  delete an address owned by the authenticated user. Default-address changes
  are applied transactionally.
- Store-owned address endpoints are not implemented.

### Stores and memberships

- `GET /api/v1/stores` and `GET /api/v1/stores/:storeId` — active public stores,
  including their public address.

- `POST /api/v1/stores` — creates an ACTIVE store and active owner membership in
  one transaction.
- `PATCH /api/v1/stores/:storeId` — `shop.update` members can edit public shop
  details and the store address. The optional `options_verres` array configures
  the shared lens catalog per shop with `{ id, enabled, supplement }` entries;
  supported designs are `design_unifocal`, `design_bifocal`,
  `design_progressive`, and `design_reading`. Supported
  treatments are `treatment_blue_light`, `treatment_photochromic`,
  `treatment_polarized`, `treatment_anti_reflective`,
  `treatment_scratch_resistant`, and `treatment_uv_protection`. Custom options
  use a UUID-based `custom-...` ID and require a `label` and `category`
  (`design` or `treatment`). Up to 30 unique options can be configured.
  Supplements must be non-negative and unknown option IDs are rejected.
  Public shop responses include the configured list.
- `DELETE /api/v1/stores/:storeId` — owner-only soft archive.
- `GET|POST /api/v1/stores/:storeId/members` — authorized listing/invitation.
- `PATCH|DELETE /api/v1/stores/:storeId/members/:memberId` — own invite
  acceptance, owner membership administration, or own membership departure.

Invitations require an existing user account; email delivery is not configured.
Ownership transfer and store analytics are not implemented.

- `GET /api/v1/stores/:storeId/manage` — member with `shop.view` read of an
  active or draft store.
- `POST /api/v1/stores` — creates an ACTIVE store and active owner membership in
  one transaction.
- `PATCH /api/v1/stores/:storeId` — `shop.update` members can edit public shop
  details and the store address.
- `DELETE /api/v1/stores/:storeId` — owner-only soft archive.
- `GET|POST /api/v1/stores/:storeId/members` — list members or create an
  employee account and active membership. Only the store owner can create an
  account. The body contains `prenom`, `nom`, `email`, `temporaryPassword`,
  `role`, optional `preset` (defaults to `read_only`), and optional
  `{code, allowed}` overrides. Account, membership, permissions, and audit
  event are committed together.
- The employee must change the 12-character-minimum temporary password at
  first login. The API blocks other authenticated operations until it is
  changed.
- `PATCH|DELETE /api/v1/stores/:storeId/members/:memberId` — own invite
  acceptance, owner membership administration, or own membership departure.

Existing pending invitations can still be accepted; creating new employee
accounts no longer depends on prior registration or email delivery. Ownership
transfer is not implemented.

### Employee permissions and portal

- `GET /api/v1/employee/me` and `GET /api/v1/employee/stores` — active
  memberships and effective store-specific permissions for the authenticated
  user.
- `POST /api/v1/auth/change-password` accepts the current temporary password
  and a new password. It is the only authenticated write available to an
  account that is required to change its temporary password; `GET /auth/me`
  remains available to render the form.
- `GET /api/v1/stores/:storeId/permissions/catalog` — stable permission codes
  and preset definitions for an active member.
- `GET /api/v1/stores/:storeId/members/:memberId/permissions` — current preset,
  explicit overrides, effective permissions, and last modifier/time.
- `PUT /api/v1/stores/:storeId/members/:memberId/permissions` — replace a
  member's preset and `{code, allowed}` overrides. Owner-only unless the owner
  explicitly grants `employees.manage_permissions`; delegated managers cannot
  grant permissions they do not have.
- Permission checks are made from the current database membership on every
  request. Roles other than `PROPRIETAIRE` do not implicitly authorize
  inventory, order, customer, financial, shop, appointment, or activity
  operations.


### Store locations

- `GET|POST /api/v1/stores/:storeId/locations` — list or create a store's

  inventory location; requires an active owner or manager membership.

  inventory location; reads require `inventory.view`, writes require
  `inventory.manage_locations`.

- `PATCH /api/v1/stores/:storeId/locations/:locationId` — update or deactivate
  a location. Locations are deactivated rather than deleted to preserve stock
  history.

### Products

- `GET /api/v1/products` — paginated active catalog search; optional `q` and
  `type` filters.
- `GET /api/v1/products/:productId` — active product, active variants and
  optical specifications.
- `POST /api/v1/products/:productId/reports` — authenticated users may report
  an active catalogue product, published stock item, or published storefront
  product. Supply `target` (`CATALOG`, `STOCK`, or `STOREFRONT`) and `type`
  (`INAPPROPRIATE_CONTENT`, `INCORRECT_INFORMATION`, `COUNTERFEIT`, `SPAM`, or
  `OTHER`). `details` is required for `OTHER` (3–1000 characters). Limited to
  5 submissions per minute per client; reports are stored for moderation.
- `GET /api/v1/products/reports/me` — list the authenticated user’s own
  paginated reports, including status and any public response from moderation.
- `GET /api/v1/admin/product-reports` — SUPER_ADMIN paginated moderation queue;
  optionally filter by `statut` (`PENDING`, `IN_REVIEW`, `RESOLVED`, `DISMISSED`).
- `PATCH /api/v1/admin/product-reports/:reportId/status` — set the report status
  to `IN_REVIEW`, `RESOLVED`, or `DISMISSED`; include a 3–1000 character
  `reason` and optionally a public `response` (up to 1000 characters).
- `PATCH /api/v1/admin/product-reports/:reportId/response` — save or update the
  public response shown to the report author; include a 3–1000 character
  `reason` and a 1–1000 character `response`.
- `POST /api/v1/admin/product-reports/:reportId/remove-product` — unpublish or
  archive the reported item and resolve its report; include a moderation
  `reason`. Storefront products are soft-deleted to preserve evidence/history.
- `POST /api/v1/admin/product-reports/:reportId/user-status` — suspend
  (`SUSPENDU`) or deactivate (`DESACTIVE`) the responsible account and resolve
  its report; include a moderation `reason` and optionally a public `response`.
  Existing last-admin safeguards apply. The admin interface provides `mailto:`
  contact links for the reporter and responsible account.
- `POST|PATCH|DELETE /api/v1/products[/:productId]` — ADMIN/SUPER_ADMIN
  catalog operations; delete archives instead of deleting the row.
- `GET|POST /api/v1/products/:productId/variants` — variant listing/create;
  writes require platform ADMIN/SUPER_ADMIN.

Barcode scan/catalog lookup is not connected. Product characteristic writes

and store listings/prices are pending.

remain pending.

### Shared eyewear catalogue

The shared catalogue is separate from product listings and shop inventory. It
stores product identity, colour variants, and image metadata only; it has no
shop-specific prices or stock quantities.

- `POST|GET /api/v1/admin/catalogue/products` — create or paginate shared
  products; optional `q`, `productType`, `isActive`, `page`, and `limit`.
- `GET /api/v1/admin/catalogue/summary` — return product, variant, verified
  image, image-coverage, and active/archive totals for the dashboard.
- `GET|PATCH|DELETE /api/v1/admin/catalogue/products/:id` — retrieve, update,
  or delete a product. Creation and updates normalize brand/reference identity;
  duplicates return `409`.
- `POST /api/v1/admin/catalogue/products/:id/variants` and
  `PATCH|DELETE /api/v1/admin/catalogue/products/:id/variants/:variantId` —
  manage colour variants and optional EANs.
- `POST /api/v1/admin/catalogue/products/:id/images`,
  `PATCH|DELETE /api/v1/admin/catalogue/images/:id` — manage image URL/storage
  metadata, source/licensing, primary designation, and verification.
- `GET /api/v1/admin/catalogue/image-contributions?page=&limit=&reviewStatus=`,
  `GET /api/v1/admin/catalogue/image-contributions/:id/image`, and
  `POST /api/v1/admin/catalogue/image-contributions/:id/verify|reject` —
  platform-admin review of public optician uploads. Verification creates or
  reuses the normalized frame product and adds a verified shared-catalogue
  image; pending and rejected uploads are not returned in shared search.
  The list can filter `PENDING`, `APPROVED`, or `REJECTED` contributions and
  includes reviewer/time and rejection reason. Rejection requires a reason.
  Review decisions are written to the shop audit journal.
- `GET /api/v1/products/image-suggestions` — authenticated shop staff image
  search. Supply `storeId` and one or more of `brand`, `reference`, `color`, or
  `model`, or `ean`; the user must have active membership and `inventory.create`
  permission in that shop. Only verified frame images are returned, archived
  variants are excluded, variant-scoped images are never mixed across colours,
  and only the single best verified catalogue image is returned. The response
  also includes exact-match `privateImages` contributed to the requesting shop;
  those are explicitly unverified and are never exposed to other shops.
- `GET /api/v1/products/catalogue-image/:id` — serves only an approved public
  upload whose shared catalogue image remains linked.
- `GET /api/v1/products/image-suggestions/external` — authenticated automatic
  free-search fallback using the same search criteria and shop permission.
  Requests are limited to 10 per minute per client. Openverse is queried with
  its commercial-use filter; Brave image search is also queried when
  `BRAVE_API_KEY` is configured. Each provider is limited to 8 upstream
  results, and the combined response is deduplicated and limited to 8. The
  response contains `providers`, partial-provider `warnings`, and `data`.
  Results retain provider, original image URL, source page/domain, and any
  available attribution/license metadata. `matchSignal` reports only text
  clues such as `BRAND_REFERENCE_TEXT_MATCH` or `SEARCH_CANDIDATE`; it never
  asserts an exact SKU match. Brave results do not include a commercial-use
  license assertion.
- `GET /api/v1/products/image-suggestions/paid` — authenticated SerpApi Google
  Images search. This endpoint is called only after an explicit user action
  and is limited to 3 requests per minute per client. It requires the
  backend-only `SERPAPI_API_KEY`; identical searches are cached for five
  minutes. For example, an optician explicitly clicks “Search other images”
  to request
  `GET /api/v1/products/image-suggestions/paid?storeId=<uuid>&brand=Ray-Ban&reference=RB5228&color=black`.
  SerpApi currently lists a 250-search free monthly tier, after which paid
  plans apply. Brave usage is subject to its account credit/pricing terms;
  automatic use should be enabled only with an account budget reviewed.

Copy `backend/.env.example` to a local backend environment file and set
`BRAVE_API_KEY` and/or `SERPAPI_API_KEY` there. Both are optional at runtime.
Never add provider keys to frontend configuration, Docker environment values,
or API responses. Providers use fixed HTTPS endpoints, strict Brave SafeSearch,
6-second request timeouts, an upstream response-size limit, a result cap,
throttling, and a five-minute in-memory result cache. External URLs are HTTPS
only, and no server-side image URL fetching or scraping is performed.

Catalogue administration requires the platform `ADMIN` or `SUPER_ADMIN` role.
Suggestions use exact brand/reference/colour, EAN, exact brand/reference,
normalized identity, and finally approximate matching, in that priority order.
Approximate results are labeled `APPROXIMATE`; they are not reported as exact.
External images are preview-only: stock creation does not persist their URL,
provider, or attribution. The optician must explicitly confirm that the stock
will be created without an external image. External results are never added to
or marked verified in the shared catalogue.


### Inventory

- `GET|POST /api/v1/stores/:storeId/inventory` — store-scoped inventory.
  `GET` accepts the optional `locationId` UUID filter to list products assigned
  to one emplacement; results remain paginated and scoped to the authorized store.
- `POST /api/v1/stores/:storeId/inventory/frame-images` — authenticated
  multipart upload requiring `inventory.create`. Fields include `image`,
  `brand`, `reference`, optional `model`, `color`, and `ean`, plus
  `visibility=PRIVATE|PUBLIC`. JPEG, PNG, and WebP files up to 10 MiB are
  decoded and re-encoded as WebP; declared MIME and actual image format must
  agree. Files are stored under the existing uploads volume at
  `uploads/montures/<safe-shop-name>-<shop-id>/{private|public}/<image-id>/<reference>-<brand>.webp`.
  Public uploads also require explicit sharing authorization and remain
  pending until platform-admin verification. Private uploads are searchable
  only by their owning shop.
- `GET /api/v1/stores/:storeId/inventory/frame-images/:imageId/image` —
  authenticated preview for an image belonging to the caller’s authorized
  shop. `DELETE` on `/api/v1/stores/:storeId/inventory/frame-images/:imageId`
  removes only an unlinked, unapproved upload.
- `GET|PATCH /api/v1/stores/:storeId/inventory/:stockId` — read a stock record
  or update its reorder threshold; stock quantity changes require a movement.
- Stock create/update DTOs accept optional `catalogueProductId` and
  `catalogueVariantId` links. A variant must belong to the referenced or inferred
  catalogue product. Existing records without these links remain valid.
- Frame stock creation can include `frameImageUploadId`; the API requires that
  the uploaded image belongs to the same shop and is not rejected. The image
  relation is persisted on the stock record, and lens stock cannot use it.
- Frame stock creation may also include a `catalogueImageId`; the API verifies
  that it is verified and belongs to the active selected product and variant.
  The stock response includes the associated image metadata. Frame stock update
  can replace or clear `catalogueImageId` and/or `frameImageUploadId`; assigning
  one image source clears the other. The additive migration that stores the
  catalogue image foreign key and contribution rejection reason is generated
  but has not been applied.
  `creationRequestId` is a UUID idempotency key and should be reused for retries.
- `GET|POST /api/v1/stores/:storeId/inventory/:stockId/movements` — immutable
  movement history and transactional operations.
- Supported movement operations: receipt, sale, return, signed adjustment,
  damage, reserve, release, and paired transfer between locations in the same
  store. Inventory is conditionally updated and movement records are inserted
  in the same transaction. Transfer destinations must already have a stock
  record.


### Store listings and pricing

- `GET /api/v1/stores/:storeId/listings` — paginated active listings.
- `GET /api/v1/stores/:storeId/listings/:listingId` — active listing detail.
- `POST /api/v1/stores/:storeId/listings` — create a listing for an active
  catalog product.
- `PATCH /api/v1/stores/:storeId/listings/:listingId` — update listing state.
- `POST /api/v1/stores/:storeId/listings/:listingId/variants` and
  `PATCH /api/v1/stores/:storeId/listings/:listingId/variants/:listingVariantId`
  — set store-specific prices, currency, SKU, barcode, and availability.

Writes require authorized store membership. Checkout resolves prices from the
database, never from client input.

### Storefront products

- `GET /api/v1/stores/:storeId/showcase-products` — list products published
  directly to the public shop.
- `POST /api/v1/stores/:storeId/showcase-products` — publish a product with
  images and an optional video. `includesLenses` indicates whether the sale
  price includes lenses; it defaults to `false` (frame only).
- `PATCH|DELETE /api/v1/stores/:storeId/showcase-products/:productId` — edit or
  remove a published product. The `includesLenses` field can be updated.

These front-office operations require the store's `shop.manage_products`
permission but do not require a paid Espace Pro feature. Back-office listing
and inventory features retain their own offer checks.

### Cart and orders

- `GET /api/v1/cart`, `POST /api/v1/cart/items`,
  `DELETE /api/v1/cart/items/:itemId`, and `DELETE /api/v1/cart` — owner-scoped
  cart operations.
- `POST /api/v1/orders` — create an order using server-side listing prices and
  stock, reserve inventory transactionally, and snapshot order details.
- `GET /api/v1/orders`, `GET /api/v1/orders/:orderId`, and
  `GET /api/v1/orders/:orderId/history` — owner-scoped order history.
- `POST /api/v1/orders/:orderId/cancel` — cancel an unpaid order and release
  its stock reservation.

Checkout currently accepts only one store per order. Orders remain pending
payment: payment creation, refund initiation, and webhook confirmation are not
exposed until a payment provider and verified webhook configuration are selected.

Store-owner workflows are separate from customer order endpoints:

- `GET /api/v1/stores/:storeId/orders/profile` — paginated, privacy-limited
  order summaries for the active vendor who owns the store. This read-only
  profile view remains available without Espace Pro.
- `GET /api/v1/stores/:storeId/orders` — paginated store orders; supports
  `status`, `from`, `to`, and `search`.
- `GET /api/v1/stores/:storeId/orders/:orderId` — details, customer summary,
  payment status, and order-status history.
- `PATCH /api/v1/stores/:storeId/orders/:orderId/status` — constrained
  business-state transition with an optional note. Only unpaid orders may be
  cancelled; that operation releases reserved stock atomically.
- `GET /api/v1/stores/:storeId/transactions` — paginated read-only payment
  records with `status`, `provider`, `from`, `to`, and `search` filters.
- `GET /api/v1/stores/:storeId/activity` and
  `GET /api/v1/stores/:storeId/activity/:activityId` — paginated audit history
  and event detail. Query filters include actor, action, entity type, dates,
  and text search.

These routes require the corresponding active membership permission. Every
data query includes the path store ID. Order changes are recorded in status history and
the audit journal in one transaction. Payment records are read-only; there is
no configured checkout, webhook verification, or refund processing.

Authenticated order owners can inspect sanitized records with
`GET /api/v1/orders/:orderId/payments` and
`GET /api/v1/orders/:orderId/refunds`. Provider payloads, idempotency keys,
checkout URLs, and internal failure details are never returned.

### Prescriptions and favorites

- `GET|POST /api/v1/clients/me/prescriptions` and
  `GET|PATCH|DELETE /api/v1/clients/me/prescriptions/:prescriptionId` — prescription and
  eye-specific data scoped to the authenticated user's client profile.
- `GET /api/v1/users/me/favorites/products` lists the authenticated user's products
  and published stock frames; `GET /api/v1/users/me/favorites/products/:productId`
  checks either type's favorite status.
- `POST|DELETE /api/v1/users/me/favorites/products/:productId` are owner-scoped and
  `POST` is idempotent. `GET|POST|DELETE /api/v1/users/me/favorites/stores[/:storeId]`
  are owner-scoped favorites for active stores. Product favorites include the active
  product image and lowest available active store-listing price when present; stock
  frame favorites require a published, in-stock frame at an active store.

### Social

- `GET /api/v1/social/feed` — public published posts.
- `GET /api/v1/social/me/publications` — own posts.
- `POST|PATCH|DELETE /api/v1/social/publications[/:postId]` — create, update,
  or soft-delete a user/store post; store posts require membership.
- `GET|POST /api/v1/social/publications/:postId/comments` and
  `DELETE /api/v1/social/comments/:commentId` — public-post comments.
- `POST|DELETE /api/v1/social/publications/:postId/like` and
  `POST|DELETE /api/v1/social/publications/:postId/repost` — likes and reposts.
- `POST|DELETE /api/v1/social/stores/:storeId/follow` — follow/unfollow stores.

Only public content is exposed; private/subscriber visibility and media
upload/delivery are not implemented. No storage keys are accepted or returned.

### Appointments and reviews

- `GET /api/v1/appointments/me`, `POST /api/v1/appointments`, and
  `POST /api/v1/appointments/:appointmentId/cancel` — customer appointment
  requests and cancellation.
- `GET /api/v1/stores/:storeId/appointments` and
  `PATCH /api/v1/stores/:storeId/appointments/:appointmentId` — store-member
  list and status transitions.
- `GET /api/v1/products/:productId/reviews` and
  `GET /api/v1/stores/:storeId/reviews` — published review lists.
- `POST /api/v1/products/:productId/reviews` and
  `POST /api/v1/stores/:storeId/reviews` — submit reviews for moderation.
- `PATCH|DELETE /api/v1/reviews/:reviewId` — edit/delete an owned review.

Product verified-purchase status is derived from completed order items.
Appointment requests do not reserve time slots because the schema has no
availability schedule or unique slot constraint.

### Notifications

- `GET /api/v1/notifications`, `GET /api/v1/notifications/unread-count`,
  `POST /api/v1/notifications/:notificationId/read`, and
  `POST /api/v1/notifications/read-all` — recipient-only notification access.
- `GET|PATCH /api/v1/notifications/preferences` — read/update channel
  preferences.

Client APIs cannot create or send notifications. Automated in-app event
generation and email/push delivery are not wired; delivery providers are not
configured.

### Virtual try-on consent and sessions

- `GET /api/v1/virtual-try-on/consent` — return the configured consent policy.
- `POST /api/v1/virtual-try-on/sessions` — create an owner-scoped session and
  record acceptance of the current server-configured consent version.
- `GET /api/v1/virtual-try-on/sessions` and
  `GET /api/v1/virtual-try-on/sessions/:sessionId` — list/read owned sessions
  and consent state.
- `POST /api/v1/virtual-try-on/sessions/:sessionId/withdraw-consent` and
  `DELETE /api/v1/virtual-try-on/sessions/:sessionId` — withdraw consent or
  close the owned session.

Session creation is disabled with `503` until
`VIRTUAL_TRYON_CONSENT_VERSION`, `VIRTUAL_TRYON_CONSENT_PURPOSE`, and
`VIRTUAL_TRYON_CONSENT_TEXT` are configured. This does not process images or
invoke an AI provider. Upload, private file access/deletion, and generated
try-on results remain unavailable until a private storage provider and AI
integration are configured.

### Store dashboard and customer history

- `GET /api/v1/stores/:storeId/dashboard` — date-filtered gross payment revenue
  and successfully processed refunds reported separately, daily/weekly/monthly/yearly revenue by
  currency, transaction counts, order status counts and recent orders,
  inventory/low-stock/out-of-stock totals and recent movements, employee
  counts/recent additions, recent store audit history, and published review
  average. `range` supports `today`, `7d`, `30d`, `3m`, `12m`, and `custom`;
  custom ranges require ISO `from` and `to` query values.
- `GET /api/v1/stores/:storeId/customers` — paginated customers with store
  purchases, order counts, and last-order date.
- `GET /api/v1/stores/:storeId/customers/:customerId/orders` — paginated
  customer orders scoped to that store.

These endpoints require an active owner or manager membership and return
minimal customer profile data. Revenue is calculated from persisted successful
payment records and refunds from successful refund records, separately grouped
by currency; order values retain their own currency in purchase history.

### Store audit history

The store activity API is append-only from normal application operations.
Member, store profile, inventory/movement, order, and listing mutations now
record server-generated events transactionally with actor identity snapshots
and before/after values where available. New stock movement rows include
available/reserved before-and-after quantities. PostgreSQL rejects updates and
deletes to audit rows except the foreign-key nulling required when an actor user
is deleted; the saved identity snapshot is preserved. Historical rows predate
these fields and are not backfilled with invented values.

### Platform administration

The following endpoints require the `SUPER_ADMIN` platform role:

- `GET /api/v1/admin/audit-logs` — paginated, filtered audit metadata; IP
  address, user-agent, and arbitrary audit metadata are excluded.
- `PATCH /api/v1/admin/product-reviews/:reviewId` and
  `PATCH /api/v1/admin/store-reviews/:reviewId` — moderate review visibility;
  each status change is written to the audit log in the same transaction.

## Authentication and authorization

Use `POST /api/v1/auth/login` for e-mail/password sign-in; application JWTs
expire in 15 minutes. For Clerk sign-in,
send the verified Clerk session token to `POST /api/v1/auth/clerk/sync` and use
that Clerk bearer token for protected routes. The API independently verifies
Clerk tokens, resolves the verified subject through the unique
`utilisateurs.clerk_user_id` field, and continues applying the database user,
role, status, and membership checks. The sync endpoint fetches the primary
email server-side and links only an existing, active application account.
New accounts must use the verified registration flow.

Clerk owns Google-session renewal and logout. Registration accepts only the
public roles `client` and `vendeur`; e-mail registration verifies the e-mail,
while Google registration skips e-mail verification when Clerk confirms the
primary address. A phone number is required and remains unverified by default.
Set `PHONE_VERIFICATION_ENABLED=true` to require phone verification; SMS
delivery then requires `WINSMS_API_KEY`. Verification codes expire after 10
minutes, allow five attempts, and can be resent after 60 seconds. Provider
credentials and the code-hashing secret are configured only in the backend
environment.

E-mail verification is controlled by `EMAIL_VERIFICATION_REQUIRED` (default
`false`) and its current value is readable from `GET /api/v1/auth/signup-config`.
When disabled, e-mail/password signup does not send a code and stores the
address as unverified. When enabled, the existing code delivery flow is used.
Signup attempts are rate-limited by IP and normalized e-mail.

Incomplete registration drafts expire after 168 hours by default. Configure
`REGISTRATION_DRAFT_TTL_HOURS` (1–8760 hours) to change the lifetime. Expired
drafts are rejected and deleted when accessed, and are cleaned up when a new
registration starts.

- `GET /api/v1/auth/signup-config` — read public signup settings.
- `POST /api/v1/auth/register` — start an e-mail registration with `role`
  (`client` or `vendeur`), names, e-mail, phone, and a 12-character-minimum
  password. Depending on `EMAIL_VERIFICATION_REQUIRED`, this returns a code
  step, an active client session, or a seller draft at shop details.
- `POST /api/v1/auth/register/google` — start registration with a verified
  Clerk/Google bearer token and public role.
- `GET /api/v1/auth/register/:registrationId` — resume a draft using the
  `x-registration-token` header.
- `DELETE /api/v1/auth/register/:registrationId` — cancel and delete a draft
  using its `x-registration-token` header.
- `POST /api/v1/auth/register/:registrationId/continue` — continue an older
  e-mail-code or phone-code draft when the corresponding verification is
  disabled.
- `POST /api/v1/auth/register/:registrationId/verify-email`,
  `/verify-phone`, and `/resend` — verify a six-digit code or request a new
  code. E-mail resends use `channel: "EMAIL"`; SMS resends are accepted only
  when phone verification is enabled.
- `POST /api/v1/auth/register/:registrationId/phone` — add the phone number to
  a Google registration; e-mail verification is already complete.
- `GET /api/v1/auth/register/:registrationId/offers` — list active seller
  offers for an eligible `vendeur` draft; the registration token is required.
- `PUT /api/v1/auth/register/:registrationId/offer` — save a selected
  `planId` and `addonIds` list to the seller draft. The server validates
  add-on ownership and stores the price and feature snapshot.
- `POST /api/v1/auth/register/:registrationId/seller-application` — submit
  optional multipart shop details and optional PDF/JPG/PNG documents (10 MB
  maximum each). If omitted, the shop name is derived from the seller profile
  and the seller can add the shop address from the storefront. The shop and
  active owner membership are created immediately; a paid offer is optional.
  This no longer enters the admin approval queue.
- `GET /api/v1/auth/seller-offer` — return the authenticated seller's saved
  offer snapshot.
- `GET /api/v1/auth/seller-offers` — list active offers for the authenticated
  seller. `PUT /api/v1/auth/seller-offer` accepts `{ "planId": "...",
  "addonIds": [] }` and immediately saves the selected offer.
- `GET /api/v1/auth/stores/:storeId/seller-offer` — return a store's saved
  offer snapshot to one of its active members.
- `GET /api/v1/admin/vendor-applications` — list pending vendor applications.
- `GET /api/v1/admin/vendor-applications/:applicationId/documents/:documentId`
  — download a private application document.
- `PATCH /api/v1/admin/vendor-applications/:applicationId` — approve or reject
  with `{ "status": "APPROVED" | "REJECTED", "reason": "..." }`.
  Seller-offer management and application review are restricted to `ADMIN`
  and `SUPER_ADMIN` accounts.
- `GET` and `POST /api/v1/admin/seller-offers` — list and create seller offers.
- `PATCH /api/v1/admin/seller-offers/:offerId` — edit an offer, its feature
  flags, optional add-ons, and display order.
- `PATCH /api/v1/admin/seller-offers/:offerId/status` and `POST
  /api/v1/admin/seller-offers/:offerId/archive` — activate/deactivate or
  archive an offer. Plans are never hard-deleted through the API. Billing
  periods are `MENSUEL`, `ANNUEL`, and `UNIQUE`; archived or edited offers do
  not change saved seller snapshots. All offers include glasses sales;
  `stock_management` controls full Espace Pro access and `ai_assistant`
  controls the optional AI feature.

## Responses and errors

Successful single-record operations return a DTO-shaped object; list operations
return the pagination envelope above. Nest exceptions produce standard HTTP
error responses: `400` invalid input, `401` missing/invalid authentication,
`403` insufficient role/membership, `404` missing/inaccessible resource, and
`409` uniqueness or business-state conflict. Internal Prisma messages should
not be exposed to API clients.

For exact model fields, optionality, enum members, mappings and constraints see
`prisma/schema.prisma`. Implemented API scope and outstanding entities are
tracked in `API_ENTITY_COVERAGE.md`.
