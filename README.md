# Bills

A private, mobile-first bill list and net worth page. It is an installable web app: on iPhone, use Share → Add to Home Screen. The icon opens full screen, without a browser toolbar.

There is no public signup. Only people the owner invites can create an account. A viewer invite is a read-only look at the owner’s bills. A family member invite lets someone create their own separate budget.

## What it does

- Monthly bills with name, amount (blank until you know it), due day, and a pay link.
- Status for this month: Paid, Due soon (within 3 days), Overdue, or Upcoming. The list is ordered by the next due date.
- One tap marks a bill paid for this month and records the date. When you mark it paid, you choose the account it comes from (or credit card). That amount leaves the account, or becomes an unpaid card charge. Undo puts the money back. History shows past months.
- A bill can be marked autopay. On its due day it is recorded as paid from the bill’s usual account, and you can still undo that for the month. Payments already recorded before this funding started are left alone.
- Summary: what’s left, total due, total paid, and what’s next. Bills with no amount are left out of the totals.
- Net worth: assets, cash, and debts for that person’s budget. Net worth is assets + cash − debts. Unpaid credit card charges count as a debt. Cash accounts can record a type and an APY. Each day you change a value, that day’s snapshot is saved, and a line chart shows the history. The owner and family members each see only their own numbers.
- Credit cards: log a charge (date, description, amount, personal or business, optional card name), see unpaid totals, and record full or partial payments from a cash account. Autopay bills paid from a credit card, like a membership, already appear here when they run — don’t add them twice.
- Viewer invites can be allowed a read-only view of the owner’s bills. Viewers never see net worth, and they cannot add, edit, or mark bills paid. Family members start with an empty budget of their own and cannot see anyone else’s data.

Optional first-run data can be supplied in the `SEED_JSON` environment variable. It is inserted once, when the owner account is created on an empty database. Later edits are left alone, and family members always start empty. Restarting the app does not re-seed. If `SEED_JSON` is unset, the lists start empty.

## Run locally

You need Node 22 and Postgres. Copy the example env and point `DATABASE_URL` at a database you control:

```bash
cp .env.example .env.local
npm install
npm test
npm run dev
```

The app listens on [http://127.0.0.1:43123](http://127.0.0.1:43123).

On a brand-new database, open that address and set the owner password (at least 10 characters). That page exists only until the owner account exists. After that it returns 404. If you set `OWNER_PASSWORD` before the first boot, the account is created for you and the setup page never appears.

A local database is enough for development:

```bash
createuser bills
createdb -O bills bills
# then set DATABASE_URL=postgres://bills@127.0.0.1:5432/bills
```

Use a password in the URL if your Postgres requires one.

`SEED_JSON` is a single JSON object:

```json
{
  "bills": [
    {
      "name": "Rent",
      "dueDay": 1,
      "amountCents": null,
      "payUrl": null,
      "autopay": false,
      "paidFrom": null
    }
  ],
  "assets": [
    { "name": "Car", "category": "Vehicles", "valueCents": 1000000, "notes": null }
  ],
  "cash": [
    {
      "name": "Savings",
      "balanceCents": 250000,
      "accountKind": "Savings",
      "apyBps": 400,
      "notes": null
    }
  ],
  "debts": [{ "name": "Loan", "balanceCents": 100000, "notes": null }],
  "businessUnits": [
    {
      "name": "Demo trailer",
      "unitType": "Travel trailer",
      "purchaseCents": 1000000,
      "expenseCents": 0,
      "expectedSaleCents": 1600000,
      "shareBps": 5000,
      "status": "in_stock"
    }
  ]
}
```

Amounts are integer cents. `dueDay` is 1–31. Asset `category` must be one of: Real estate, Vehicles, Boats, RV-trailer inventory, Equipment, Investments, Other. Optional `locked` marks an asset or cash account as long-term / untouchable and keeps cash out of spendable totals; it still counts in net worth. Cash `accountKind` is Checking, Savings, Cash, or Money market. `apyBps` is basis points (400 = 4%). Business `unitType` is Fifth wheel, Travel trailer, Toy hauler, Motorhome, Boat, Truck, or Other. `shareBps` is 5000 for a 50% share. Arrays may be omitted or empty. Sales are entered in the app and are not seeded.

## Deploy on Render with Neon

The app is meant to be deployed from a private GitHub repository, or from a private container image if Render cannot clone the repo.

1. In Neon, create a project and copy the **pooled** connection string (`-pooler` in the host).
2. Create a Render web service from this repo (Blueprint via `render.yaml`, or a Node web service). Use the free plan unless you want it to stay awake.
3. Set `DATABASE_URL` to the Neon pooled string. Set `SEED_JSON` to the first-run data if you want the lists pre-filled. Leave `OWNER_PASSWORD` unset so the one-time setup page appears and you pick the password yourself.
4. Open the service URL and complete setup. In Settings, add and verify the owner email once SMTP is configured.
5. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` so the app can send verification and sign-in codes. Leave them unset and the owner can still log in with a password; family and viewer signups need email working.
6. On iPhone: Safari → Share → Add to Home Screen.

`render.yaml` uses the free web instance, which sleeps after about 15 minutes of quiet. The first open after that takes a few seconds. Change `plan` to `starter` (or the current paid instance you prefer) if you want it to stay awake.

Forgot the password: set `OWNER_PASSWORD` to the new one and `RESET_OWNER_PASSWORD` to `true`, redeploy, log in, then set `RESET_OWNER_PASSWORD` back to `false` and redeploy again. That signs every device out.

For a custom domain, set `APP_URL` to `https://your-domain` so invite links use it. Otherwise invite links use Render’s `RENDER_EXTERNAL_URL`.

## Accounts, invites, and email

- Login uses Argon2id. Production uses 19 MiB of memory and 2 iterations. Sessions are random tokens stored only as a SHA-256 hash, in an `httpOnly`, `SameSite=Lax` cookie. The cookie is `Secure` when `NODE_ENV` is production (Render’s HTTPS edge).
- Login is limited to 8 failures per IP per 15 minutes.
- Every account needs an email. A new account is not active until the person enters a 6-digit code sent to that address. After the password at login, the same kind of code is required, unless the device is marked trusted for 30 days. Codes are stored only as a hash, expire in 10 minutes, can be used once, and are limited to 5 attempts, with a short wait before a resend.
- The owner can add and verify an email in Settings. Until that email is verified, or if SMTP is not configured yet, the owner can still log in with a password so they are not locked out. Settings shows a clear notice in that case.
- Email is sent with SMTP through nodemailer. Set `SMTP_HOST`, `SMTP_PORT` (587 is the default), `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM`. Optional `SMTP_SECURE=true` forces TLS (also used automatically on port 465). A Gmail app password or a Resend SMTP key both work. `MAIL_TEST_INBOX=1` records messages in memory for tests and does not send them.
- `/signup`, `/register`, and `/invite` without a token return 404. An invite link is single-use, lasts 7 days, and can be revoked. A bad, used, expired, or revoked token is a 404.
- Viewer invites start with no access. Settings → People → Allow view gives a read-only look at the owner’s bills. Revoke access hides it again. Family member invites create a separate account; that person never sees the owner’s bills or net worth, and the owner never sees theirs.
- Pages are rendered per request, the service worker does not store responses, and there are no third-party scripts or trackers.

## Scripts

```bash
npm run dev    # http://127.0.0.1:43123
npm test       # status rules plus database tests
npm run build
npm start      # respects PORT, binds 0.0.0.0
```

Budget Boi helpers (need `DATABASE_URL`; not public HTTP routes):

```bash
npx tsx scripts/add-sale.ts --sold-on 2026-11-01 --year 2021 --make Demo --model Trailer --purchase 10000 --sale 16000 --type retail --tax 0
npx tsx scripts/add-charge.ts --date 2026-11-29 --description "Fuel" --amount 40 --category personal
npx tsx scripts/pay-charge.ts --id CHARGE_ID --amount 40 --account "Savings" --date 2026-11-29
```
