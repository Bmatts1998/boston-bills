# Bills

A private, mobile-first bill list and net worth page. It is an installable web app: on iPhone, use Share → Add to Home Screen. The icon opens full screen, without a browser toolbar.

There is no public signup. The owner is the only account until they create a one-time invite from Settings.

## What it does

- Monthly bills with name, amount (blank until you know it), due day, and a pay link.
- Status for this month: Paid, Due soon (within 3 days), Overdue, or Upcoming. The list is ordered by the next due date.
- One tap marks a bill paid for this month and records the date. Undo removes it. History shows past months.
- A bill can be marked autopay. On its due day it is recorded as paid, and you can still undo that for the month. Each bill can also say which account it is paid from.
- Summary: what’s left, total due, total paid, and what’s next. Bills with no amount are left out of the totals.
- Net worth (owner only): assets, cash, and debts. Net worth is assets + cash − debts. Cash accounts can record a type and an APY. Each day you change a value, that day’s snapshot is saved, and a line chart shows the history.
- Invited people can be allowed a read-only view of bills. They never see net worth, and they cannot add, edit, or mark bills paid.

Optional first-run data can be supplied in the `SEED_JSON` environment variable. It is inserted once, when the owner account is created on an empty database. Later edits are left alone. Restarting the app does not re-seed. If `SEED_JSON` is unset, the lists start empty.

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
  "debts": [{ "name": "Loan", "balanceCents": 100000, "notes": null }]
}
```

Amounts are integer cents. `dueDay` is 1–31. Asset `category` must be one of: Real estate, Vehicles, Boats, RV-trailer inventory, Equipment, Investments, Other. Cash `accountKind` is Checking, Savings, or Cash. `apyBps` is basis points (400 = 4%). Arrays may be omitted or empty.

## Deploy on Render with Neon

The app is meant to be deployed from a private GitHub repository, or from a private container image if Render cannot clone the repo.

1. In Neon, create a project and copy the **pooled** connection string (`-pooler` in the host).
2. Create a Render web service from this repo (Blueprint via `render.yaml`, or a Node web service). Use the free plan unless you want it to stay awake.
3. Set `DATABASE_URL` to the Neon pooled string. Set `SEED_JSON` to the first-run data if you want the lists pre-filled. Leave `OWNER_PASSWORD` unset so the one-time setup page appears and you pick the password yourself.
4. Open the service URL and complete setup.
5. On iPhone: Safari → Share → Add to Home Screen.

`render.yaml` uses the free web instance, which sleeps after about 15 minutes of quiet. The first open after that takes a few seconds. Change `plan` to `starter` (or the current paid instance you prefer) if you want it to stay awake.

Forgot the password: set `OWNER_PASSWORD` to the new one and `RESET_OWNER_PASSWORD` to `true`, redeploy, log in, then set `RESET_OWNER_PASSWORD` back to `false` and redeploy again. That signs every device out.

For a custom domain, set `APP_URL` to `https://your-domain` so invite links use it. Otherwise invite links use Render’s `RENDER_EXTERNAL_URL`.

## Accounts and invites

- Login uses Argon2id. Production uses 19 MiB of memory and 2 iterations. Sessions are random tokens stored only as a SHA-256 hash, in an `httpOnly`, `SameSite=Lax` cookie. The cookie is `Secure` when `NODE_ENV` is production (Render’s HTTPS edge).
- Login is limited to 8 failures per IP per 15 minutes.
- `/signup`, `/register`, and `/invite` without a token return 404. An invite link is single-use, lasts 7 days, and can be revoked. A bad, used, expired, or revoked token is a 404.
- Invited people start with no access. Settings → People → Allow view gives a read-only bill list. Revoke access hides it again. Net worth routes return 404 for anyone who is not the owner.
- Pages are rendered per request, the service worker does not store responses, and there are no third-party scripts or trackers.

## Scripts

```bash
npm run dev    # http://127.0.0.1:43123
npm test       # status rules plus database tests
npm run build
npm start      # respects PORT, binds 0.0.0.0
```
