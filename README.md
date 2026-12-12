# SIKA Portail Partenaires

Partner portal for registering SIKA invoices and tracking tier-based loyalty jetons, plus an admin workspace for approvals, clients, leaderboard, and gift catalog management.

## Stack

- **Client:** React, TypeScript, Vite, React Router, Tailwind CSS
- **Server:** Express, TypeScript, JWT in httpOnly cookies, Nodemailer, Multer
- **Database:** MongoDB via Mongoose

## Prerequisites

- Node.js 20 or later
- MongoDB (local, Docker, or MongoDB Atlas)
- SMTP credentials (required to approve partner accounts)

## Setup

```bash
npm install
```

Copy the example env file and fill in your own values:

```bash
cp server/.env.example server/.env
```

Required in `server/.env`:

- `MONGODB_URI`
- `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (long random strings)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` (only for seeding; use a strong password)

SMTP must be configured in production for password-reset links to be emailed. In local development without SMTP, the reset page shows a development-only link.

**Never commit `server/.env`.** It is gitignored on purpose.

Optional local MongoDB via Docker:

```bash
docker compose up -d
```

The API uses MongoDB transactions for invoice approval and point spending, so `MONGODB_URI` must connect to a replica set (including local deployments). The supplied Compose configuration starts a single-node `rs0` replica set.

## Loyalty setup and legacy data

The four seeded SikaShield products include their jetons-per-roll rate and rolls per palette. Sika Igolflex-115 EG is configured as a Turbo Bonus product (1 point per seau) and is collected as an optional add-on for each invoice product rather than offered as a main product choice. These fixed Igolflex points do not add to the yearly roll-tier count.

Before deploying the roll-based loyalty changes to a database with existing products or invoices, back up the database and run the one-time migration:

```bash
npm run migrate:roll-points
```

The migration configures missing rates for the four seeded products and snapshots the current product rate and palette size onto older invoice lines where the product is configured. It does not change point lots or balances. Review its output for unresolved invoice lines and configure those products before partners use the portal; unconfigured historical invoice lines cannot be used to calculate yearly points.

To add or update the Turbo Bonus product in an existing database, run:

```bash
npm run migrate:igolflex
```

The migration updates the Igolflex product configuration and removes its old roll/palette rates. It does not change existing invoice or point records.

Loyalty totals use progressive yearly roll tiers. Jetons are issued into year-tagged lots, expire on December 31 of the following year, and are spent oldest first. Partners only receive jeton totals and tier/expiry information from the API.

For the one-time clean-history transition, back up the database, then run the guarded cleanup against the intended database:

```bash
RESET_LEGACY_LOYALTY=true npm run migrate:reset-legacy-loyalty -w server
```

This deletes legacy invoices, point entries, and gift redemptions, and sets partner cached balances to zero. Do not run it after new loyalty lots, avoirs, or follow-up cases have been created; the script refuses that state.

The in-app Avoir workflow has been removed. To delete its existing records and history, back up the database and run the separately guarded cleanup only against the intended database:

```powershell
$env:DELETE_AVOIR_DATA = "true"
npm run migrate:remove-avoirs -w server
Remove-Item Env:\DELETE_AVOIR_DATA
```

This removes Avoir and follow-up documents, their point-history and audit entries, Avoir counters and invoice revision fields, plus the associated uploaded Avoir files. It deliberately preserves point lots and cached partner balances, so past adjustments remain reflected in current balances.

## Run

From the repository root:

```bash
npm run dev
```

- App: http://localhost:5173
- API: http://localhost:5000 (Vite proxies `/api` and `/uploads`)
- The current client interface is French-only.

## Seed admin account

After configuring `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `server/.env`:

```bash
npm run seed
```

This creates (or updates) the admin user from those env values, plus default products/gifts.

- Admin lands on `/admin` (pending accounts, clients, leaderboard, gifts)
- Partners sign up themselves and wait for admin approval

Approving a pending signup generates a password and emails it via SMTP. If SMTP fails, the account stays pending.

## Auth notes

- Passwords are hashed with bcrypt.
- Access token is a short-lived JWT in an httpOnly cookie; refresh tokens are hashed in MongoDB.
- Keep the app and API same-origin in development via the Vite proxy.

## Deploy notes

- Frontend (e.g. Vercel): set `VITE_API_URL` to the API base URL
- Backend (e.g. Render): set the same secrets as `server/.env`, plus `CLIENT_ORIGIN` to the frontend URL and `NODE_ENV=production`
- Do not put real passwords, JWT secrets, or SMTP credentials in this README or in source files

## Main areas

- Partner: invoices, yearly palier progress, expiring jetons with days remaining, gifts catalog, profile
- Admin: approve/reject accounts and invoices, configure products, list clients, leaderboard, gifts, and ads
