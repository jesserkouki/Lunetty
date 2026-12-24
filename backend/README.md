<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

### Product read cache

Product list and detail reads can use Redis through the products module only.
The cache is disabled by default; set these values in the backend environment
to enable it:

```env
PRODUCTS_CACHE_ENABLED=true
PRODUCTS_REDIS_HOST=localhost
PRODUCTS_REDIS_PORT=6379
PRODUCTS_REDIS_PASSWORD=
PRODUCTS_REDIS_TLS=false
PRODUCTS_CACHE_LIST_TTL_SECONDS=30
PRODUCTS_CACHE_ITEM_TTL_SECONDS=300
PRODUCTS_CACHE_REDIS_TIMEOUT_MS=100
```

In Docker Compose, the backend uses the `redis` service hostname by default.
Set `PRODUCTS_CACHE_ENABLED=false` and restart the backend to disable it; the
flag is checked on each cache operation. Product writes, store listing
price/availability changes, and store status changes invalidate affected
product reads. Redis failures are logged and bypassed in favor of PostgreSQL.
Cache hit/miss, lookup timing, and database-load timing are logged by
`ProductsCacheService`.

## Authentication and database CRUD

The backend uses a domain-oriented modular monolith. Feature modules expose
versioned HTTP endpoints, application services implement business rules, and
Prisma is kept at the persistence boundary. The Prisma schema is the source of
truth for database field and model names.

Set `AUTH_JWT_SECRET` to a random secret of at least 32 characters and
`DATABASE_URL` to the PostgreSQL connection string before starting the API.

Frame-reference photo scanning also requires `GROQ_API_KEY` in the backend
environment. `GROQ_VISION_MODEL` is optional and defaults to
`qwen/qwen3.8-27b`; keep the API key on the server and never expose it through
a `NEXT_PUBLIC_*` variable.

E-mail and Google registration create a resumable draft. E-mail registration
requires e-mail verification; a phone number is required but remains
unverified by default. Google registration skips e-mail verification when
Clerk confirms the primary address. Phone verification can be enabled later
with `PHONE_VERIFICATION_ENABLED=true`. Seller accounts remain pending until
an administrator approves the application. Passwords are stored as scrypt
hashes; access tokens expire after 15 minutes.

Configure registration delivery in the private backend environment:

```env
VERIFICATION_CODE_SECRET=<random secret of at least 32 characters>
RESEND_API_KEY=<Resend API key>
RESEND_FROM_EMAIL=<verified sender address>
AFTER_SALES_UNSUBSCRIBE_URL=https://your-frontend.example/after-sales/unsubscribe
EMAIL_VERIFICATION_REQUIRED=false
PHONE_VERIFICATION_ENABLED=false
```

E-mail verification is disabled by default; `GET /api/v1/auth/signup-config`
exposes the setting to the signup form. E-mail/password accounts created while
it is disabled retain an unverified e-mail, and signup-created accounts record
their signup method. Verification codes are hashed, expire after 10 minutes,
allow five attempts, and can be resent after 60 seconds. Signup attempts and
code sends are limited by e-mail and IP. Phone verification is off unless
explicitly enabled; only then is `WINSMS_API_KEY` required and SMS delivery
enabled. Never expose these values through a `NEXT_PUBLIC_*`
variable.

After-sales reminder e-mails use the same Resend credentials. Configure
`AFTER_SALES_UNSUBSCRIBE_URL` with the public frontend unsubscribe page; the
reminder service appends a one-time token. Loyalty and reminder rules are
disabled by default, and reminders are only scheduled for the client's explicit
consent for that purpose and channel. If a refund or credit note is issued
after some points from that sale have already been spent or expired, only the
remaining points are recovered; the audit records the unrecoverable balance
instead of allowing the loyalty balance to become negative.

### Clerk / Google authentication

The API accepts either its existing 15-minute application JWT or a verified
Clerk session token. Clerk tokens are checked with `@clerk/backend` and an
explicit authorized-party allowlist; every protected request then resolves the
verified Clerk subject to an existing `utilisateurs.clerk_user_id` link and
still applies the database account status, role, and membership rules.

Set these values in the backend's private environment:

```env
CLERK_SECRET_KEY=sk_test_...
CLERK_AUTHORIZED_PARTIES=http://localhost:3000,http://localhost:3001,https://your-production-domain
```

Docker Compose defaults `CLERK_AUTHORIZED_PARTIES` to
`http://localhost:3001` for the local frontend. Set
`CLERK_AUTHORIZED_PARTIES` in the project-level `.env` to override it with the
exact frontend origins used by your deployment.

Use the matching Clerk instance's secret key and include only the exact
frontend origins permitted to mint session tokens. Never expose the secret key
to the frontend. `POST /api/v1/auth/clerk/sync` requires a Clerk bearer token;
the API verifies the token, fetches the primary email from Clerk, and creates
or links the existing `Utilisateur` record idempotently. Linking by email is
allowed only for a verified Clerk email and an unlinked, active application
user. A conflicting Clerk identity or inactive account is rejected. New
application users are created only through verified registration; Clerk sync
does not create accounts on its own.

Review and apply the additive migration
`prisma/migrations/20261117010000_add_clerk_user_id/migration.sql` through the
database deployment process before enabling Clerk sign-in. Migrations are not
applied automatically at API startup.

Docker Compose does not apply database migrations during API startup. Review
each migration against the target database, then deploy it explicitly; do not
use `prisma db push` or a reset as a startup shortcut.

### Client settings and appointment reminders

The client dashboard uses the authenticated profile, avatar, prescription,
notification-preference, data-export, account-deactivation, and appointment
endpoints. Prescription documents are stored privately under `uploads/` and
served only through authenticated owner or explicitly shared appointment
endpoints. Keep the Compose `backend_uploads` volume attached to preserve these
files across container rebuilds.

The migrations `20261118010000_add_notification_reminder_enums` and
`20261118020000_client_dashboard_settings` add the active-prescription
constraint, appointment sharing relation, reminder notification relation, and
SMS preference enum. Review and deploy them with `npx prisma migrate deploy`
before rolling out this application version; they are not run at startup.
The backend creates one persisted in-app reminder between 23 and 24 hours
before an eligible appointment. Email and SMS preferences are stored, but
message delivery requires configured providers and is not enabled by these
migrations.

The additive migration `20261211120000_idempotent_stock_creation` adds a
nullable unique request ID to stock records so clients can safely retry stock
creation. Review and deploy it with `npx prisma migrate deploy` before enabling
the updated stock-creation workflow.

All API routes use the `/api/v1` prefix. Authentication endpoints:

- `GET /api/v1/auth/signup-config` returns public signup settings.
- `POST /api/v1/auth/register` with `role` (`client` or `vendeur`), name,
  e-mail, phone, and password; starts e-mail verification only when
  `EMAIL_VERIFICATION_REQUIRED=true`. The phone is stored as unverified unless
  phone verification is explicitly enabled.
- `POST /api/v1/auth/register/google` with a verified Clerk bearer token and
  `role`; starts a Google registration and skips e-mail verification.
- `GET /api/v1/auth/register/:registrationId` resumes a draft using its
  registration token.
- `POST /api/v1/auth/register/:registrationId/continue` continues an older
  draft paused at e-mail or phone verification when the relevant setting is
  disabled.
- `POST /api/v1/auth/register/:registrationId/verify-email` and
  `/verify-phone` verify e-mail and, when enabled, phone codes.
- `POST /api/v1/auth/register/:registrationId/resend` resends a code after the
  cooldown.
- `POST /api/v1/auth/register/:registrationId/seller-application` submits
  optional seller details and private business documents while retaining the
  configured e-mail verification policy. If shop details are omitted, the
  shop name comes from the seller profile and its address can be added later
  from the storefront. The shop is activated immediately without admin approval.
- `POST /api/v1/auth/login` with `{ "email", "password" }`
- `POST /api/v1/auth/clerk/sync` with a verified Clerk bearer token
- `GET /api/v1/auth/me` requires a bearer token

- `POST /api/v1/auth/change-password` requires the current and new password.
  Employee accounts created by a store owner must change their temporary
  password before accessing other authenticated endpoints.


Implemented modules include users, client and seller profiles, stores and
memberships, products and variants, and store-scoped inventory. These use
domain-specific authorization and workflows instead of generic table CRUD.

See `API_ENTITY_COVERAGE.md` for the status and management path of each Prisma
model. Backend-native token refresh/logout endpoints and password recovery are
not enabled; Clerk owns Google-session renewal and logout. Payments and some
external integrations remain unavailable until configured.

Authorized opticians can scan a frame inscription using
`POST /api/v1/stores/{storeId}/inventory/scan-reference` with an `image`
multipart field; the recognized inscription is returned for the stock form.

Interactive API documentation is served at `http://localhost:3000/api/docs`
when the backend is running. Use the **Authorize** button with a bearer access
token to test the protected domain routes.

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

This project is already instrumented. To connect it, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It writes the app key and secret into `.env` and makes every `nest start` script (`start`, `start:dev`, `start:debug`) load it. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand: create an application and an API key at [observe.nestjs.com](https://observe.nestjs.com), and set the pair as `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment the app runs in.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
