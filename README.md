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

**Never commit `server/.env`.** It is gitignored on purpose.

Optional local MongoDB via Docker:

```bash
docker compose up -d
```

The API uses MongoDB transactions for invoice approval, point spending, and avoir processing, so `MONGODB_URI` must connect to a replica set (including local deployments). The supplied Compose configuration starts a single-node `rs0` replica set.

## Loyalty setup and legacy data

The four seeded products include their indicative price, coefficient, and rolls per palette. Additional products used for invoices must be configured by an admin with an indicative price, a coefficient no greater than `1.20`, and rolls per palette.

Loyalty totals use progressive yearly tiers and a 4% cap on validated HT revenue. Jetons are issued into year-tagged lots, expire on December 31 of the following year, and are spent oldest first. Partners only receive jeton totals and tier/expiry information from the API.

For the one-time clean-history transition, back up the database, then run the guarded cleanup against the intended database:

```bash
RESET_LEGACY_LOYALTY=true npm run migrate:reset-legacy-loyalty -w server
```

This deletes legacy invoices, point entries, and gift redemptions, and sets partner cached balances to zero. Do not run it after new loyalty lots, avoirs, or follow-up cases have been created; the script refuses that state.

## Run

From the repository root:

```bash
npm run dev
```

- App: http://localhost:5173
- API: http://localhost:5000 (Vite proxies `/api` and `/uploads`)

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

- Partner: invoices, yearly palier progress, expiring jetons, avoirs, gifts catalog, profile
- Admin: approve/reject accounts and invoices, manage avoirs/follow-up cases, configure products, list clients, leaderboard, gifts, and ads
