# Fihaara

Online shop built with Next.js 16, Supabase and Vercel. Customers browse, search and filter products, order as a guest or with an account, pay by bank transfer and upload the bank slip. Staff manage products, stock, orders, payments, users and roles in the admin panel at `/admin`.

This guide assumes no coding experience. Follow the steps in order. Each step says where to click.

---

## What's in the box

| Part | Where |
| --- | --- |
| Database tables, security rules, order logic | `supabase/migrations/` (5 files, run in order) |
| Sample categories, delivery areas, bank account | `supabase/seed.sql` |
| Shop pages (home, search, product, cart, checkout, order tracking, account) | `src/app/(shop)/` |
| Admin panel (dashboard, orders, products, stock, categories, users, settings, audit log) | `src/app/admin/` |
| Image compression | `src/lib/images.ts` (server) and `src/components/compress.ts` (browser) |
| Security headers | `next.config.ts` |
| Script to create the first Super Admin | `scripts/create-super-admin.mjs` |
| Nightly backup and automatic checks | `.github/workflows/` |

---

## 1. Install the tools (once)

1. Install **Node.js 22 LTS** from https://nodejs.org (choose "LTS").
2. Install **Git** from https://git-scm.com.
3. Install **Visual Studio Code** from https://code.visualstudio.com (an editor to open the project).
4. Create free accounts at **https://supabase.com**, **https://vercel.com** and **https://github.com**.

To check Node is installed, open a terminal (Mac: Terminal app; Windows: "Command Prompt") and type `node -v`. You should see `v22...`.

## 2. Create the Supabase project

1. In Supabase, click **New project**. Name it `fihaara`, choose a strong database password (save it in a password manager), and pick the region **Southeast Asia (Singapore)**.
2. Wait until the project is ready.

### Create the database

1. Open **SQL Editor** in the left menu and click **New query**.
2. Open `supabase/migrations/20261129000001_schema.sql` from this project in VS Code, copy everything, paste it into the SQL editor and click **Run**. You should see "Success".
3. Do the same, one at a time and in this order, for:
   - `20261129000002_rbac_rls.sql`
   - `20261129000003_functions.sql`
   - `20261129000004_storage_cron.sql`
   - `20261130000005_external_images.sql` (lets demo products use free Unsplash photo links)
4. Optional: run `supabase/seed.sql` to add sample categories, delivery areas and a placeholder bank account. You can change all of it later in the admin panel.

> If step 4 of the migrations says `pg_cron` is not available, go to **Database > Extensions**, turn on **pg_cron**, and run that file again.

### Configure sign-in (Authentication)

In **Authentication**:

1. **URL Configuration**: set **Site URL** to `http://localhost:3000` for now (change it to your real domain when you go live). Under **Redirect URLs** add `http://localhost:3000/**` and later `https://yourdomain.mv/**`.
2. **Sign In / Providers > Email**: keep Email on, keep **Confirm email** on, set **Minimum password length** to 10.
3. **Multi-Factor**: make sure **TOTP (App Authenticator)** is enabled.
4. **Emails > Templates**: the links in emails must go to this app's `/auth/confirm` page. Replace the link in each template:

   | Template | Link to use |
   | --- | --- |
   | Confirm signup | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/account` |
   | Invite user | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` |
   | Reset password | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery` |
   | Magic link | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=magiclink` |

   For example, the Reset password template body can be:
   `<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Reset your password</a></p>`
5. **Emails > SMTP Settings**: Supabase's built-in email only sends a few emails per hour and is for testing. Before launch, turn on **Custom SMTP** and use your Resend account (Resend shows the SMTP host, user and password).

### Copy your keys

Go to **Project Settings > API Keys**. You need:

- **Project URL** (also under Project Settings > Data API)
- **Publishable key** (starts with `sb_publishable_`)
- **Secret key** (starts with `sb_secret_`). Treat it like a password. It must never appear in browser code or be shared.

## 3. Run the shop on your computer

1. Open the `fihaara` folder in VS Code. Open the terminal inside VS Code (**Terminal > New Terminal**).
2. Copy the settings file:
   - Mac/Linux: `cp .env.example .env.local`
   - Windows: `copy .env.example .env.local`
3. Open `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` from step 2.
   - `ORDER_ACCESS_SECRET`: run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` in the terminal and paste the result.
   - `CRON_SECRET`: run the same command again and paste a different result.
   - Leave the email and Turnstile lines empty for now. Emails will be printed in the terminal instead of sent.
4. Install the packages: `npm install`
5. Start the site: `npm run dev`
6. Open http://localhost:3000 in your browser.

## 4. Create the first Super Admin

In a second terminal (leave `npm run dev` running):

```
npm run create-admin -- you@example.com
```

Type a password of at least 12 characters when asked. Then:

1. Open http://localhost:3000/admin/login and sign in.
2. Install an authenticator app on your phone (Google Authenticator, Microsoft Authenticator or 1Password).
3. Click **Set up authenticator**, scan the QR code, and type the 6-digit code.

You are now in the admin panel. The script only works once; after that, invite people from **Users & roles**.

## 5. Set up the shop in the admin panel

1. **Settings**: store name and contact details, your real bank accounts, delivery areas and fees, payment window (default 48 hours).
2. **Categories**: create your categories (up to 2 levels, for example Clothing > Women).
3. **Products > New product**: fill in the details and save. On the next screen:
   - upload images (the first is the main image),
   - add options such as `Size: S, M, L` (one per line) to create variants,
   - set stock for each variant with **Adjust stock**,
   - change the status to **Active** to show it in the shop.
4. **Users & roles**: invite staff and give each a role.

| Role | Can do |
| --- | --- |
| Super Admin | Everything, including users, roles, settings and the audit log |
| Product Manager | Products, categories, images, stock, dashboard |
| Order Manager | Orders, bank slips, approve/reject/deliver, stock adjustments, CSV export, dashboard |
| Viewer | Dashboard and orders, with customer contact details hidden |

## 6. Put it online (GitHub + Vercel)

1. Create a **private** repository on GitHub and upload this folder. In VS Code use **Source Control > Publish to GitHub**, choose private. `.env.local` is not uploaded (it is listed in `.gitignore`).
2. In Vercel, click **Add New > Project**, import the repository.
3. Under **Environment Variables**, add every line from your `.env.local`, but set `NEXT_PUBLIC_SITE_URL` to your Vercel address (for example `https://fihaara.vercel.app`) or your domain.
4. Click **Deploy**.
5. Back in Supabase **Authentication > URL Configuration**, set **Site URL** to the same address and add it to **Redirect URLs**.

The function region is set to Singapore (`sin1`) in `vercel.json` to sit next to the database.

### Important: Vercel plan

Vercel's free Hobby plan is for personal, non-commercial use only. You can build and test on Hobby, but **upgrade the project to Vercel Pro before real customers buy**. On Pro you can also change the cron in `vercel.json` from daily to hourly (`"0 * * * *"`) so payment reminders go out sooner.

### Emails and bot protection (before launch)

1. **Resend** (https://resend.com): add and verify your domain, create an API key, and set `RESEND_API_KEY`, `EMAIL_FROM` (for example `Fihaara <orders@yourdomain.mv>`) and `ORDER_ALERT_EMAILS` (staff who should get "slip uploaded" emails) in Vercel.
2. **Cloudflare Turnstile** (free, in the Cloudflare dashboard): create a widget for your domain and set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Without these keys the bot check is skipped in development, and in production the protected forms refuse submissions, so do not launch without them.

Redeploy in Vercel after changing environment variables.

## 7. Backups

Supabase Free has no daily backups. This project includes a nightly backup that runs on GitHub:

1. In Supabase, click **Connect** and copy the **Session pooler** connection string. Replace `[YOUR-PASSWORD]` with your database password.
2. In GitHub, open your repository, then **Settings > Secrets and variables > Actions > New repository secret**:
   - `SUPABASE_DB_URL` = the connection string
   - `BACKUP_PASSPHRASE` = a long random string. Save it in your password manager too: you need it to restore.
3. Go to **Actions > Nightly database backup > Run workflow** to test it.

Backups are kept for 30 days as encrypted files in the Actions tab. To restore one, download it and run:
`gpg --decrypt fihaara-YYYYMMDD.dump.gpg > backup.dump`, then `pg_restore --no-owner --dbname "<connection string>" backup.dump`.

Product images and slips are stored in Supabase Storage and are not in this backup. Download the `products` bucket from **Storage** once a month, or move to Supabase Pro.

## 8. Before you launch: checklist

- [ ] Vercel project upgraded to Pro
- [ ] Custom domain connected in Vercel; Site URL and Redirect URLs updated in Supabase
- [ ] Custom SMTP set in Supabase; Resend domain verified
- [ ] Turnstile keys set
- [ ] Real bank accounts and delivery fees in Settings; sample data removed
- [ ] Every staff member signed in once and set up two-factor
- [ ] **Advisors > Security Advisor** in Supabase shows no errors
- [ ] One backup run succeeded, and you restored it once into a test project
- [ ] Privacy policy and terms (`src/app/(shop)/privacy` and `terms`) reviewed for Maldives requirements
- [ ] Full test order: place order, upload slip, approve, deliver; and reject one to check stock comes back

## How security works (short version)

- **The database is the guard.** Every table has Row Level Security. Customers can only read their own orders. Staff can only do what their role allows, and only after two-factor sign-in (the database checks for it on every request).
- **Orders, stock and payments change only through database functions.** Placing an order locks the stock rows, so two people cannot buy the last item. Every change is recorded in the order history and the audit log, which nobody can edit or delete.
- **Prices are never taken from the browser.** The server recalculates totals at checkout.
- **Bank slips are private.** They live in a private storage bucket. Staff see them through links that expire after 5 minutes. Guests reach their order only with the secret link from their email, or with the order number plus their phone number.
- **Uploads are checked and re-encoded.** Files are identified by their contents, re-saved (which removes hidden data and photo location), and size-limited. PDFs with active content are refused.
- **Attacks are slowed down.** Sign-in, checkout, tracking and uploads are rate-limited, and public forms use Turnstile.
- **Security headers** (HTTPS only, content security policy, no framing) are set in `next.config.ts`.

Keep Next.js up to date: run `npm update next` after each Next.js security release (they publish one roughly every month) and redeploy. The project requires Next.js 16.4.5 or later and sharp 0.35.5 or later, which include the November 2026 security fixes.

## Image settings

| | Product images | Bank slips |
| --- | --- | --- |
| Browser before upload | Up to 2560 px, JPEG quality 95 | Up to 2400 px, JPEG quality 90 |
| Server stores | WebP quality 88 in 1600, 800, 400 and 200 px | One WebP, quality 70, up to 2000 px, lightly sharpened |
| Typical size | 150–300 KB for all four sizes | 150–300 KB |

## Differences from the PRD

These were deliberate choices for the free plan or simplicity. Each can be changed later.

- **Rate limiting** uses a small Postgres table instead of Upstash, so there is one less service to set up.
- **The cart is kept in a secure cookie** for everyone (guests and signed-in customers), not in the database.
- **Content Security Policy** allows inline scripts, because Next.js needs them for pages that are cached. A nonce-based policy would make every page slower.
- **Staff session time limits** (12 hours / 30 minutes idle) need Supabase Pro (**Authentication > Sessions**). Until then, disabling a staff user cuts their access at once, because the database checks every request.
- **Staff invite links** expire after 24 hours (Supabase's limit), not 48.
- **Product descriptions are plain text** (line breaks are kept). This removes the risk of script injection from rich text.
- **Unpaid orders** that pass the payment deadline become **Rejected** (reason: payment window expired) instead of a separate Expired status, so the five statuses stay as specified.
- **HEIC photos**: iPhones convert them to JPEG when uploading from Safari. Where a browser cannot read HEIC, the customer is asked to upload a screenshot or JPEG.
- **Not included yet:** automated tests (Playwright), Sentry error monitoring, Dhivehi language, SMS, wishlist and CSV product import (the v1.1 items).

## Useful commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Run the site locally at http://localhost:3000 |
| `npm run build` | Check that the site builds, as Vercel will |
| `npm run typecheck` | Check the code for type errors |
| `npm run create-admin -- email` | Create the first Super Admin (once) |
