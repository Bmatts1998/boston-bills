import pg from "pg";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 40),
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'member')),
  can_view_bills boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_one_owner ON users (role) WHERE role = 'owner';
CREATE UNIQUE INDEX IF NOT EXISTS users_name_lower ON users (lower(display_name));

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions (user_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  id bigserial PRIMARY KEY,
  ip_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_ip_created ON login_attempts (ip_hash, created_at);

CREATE TABLE IF NOT EXISTS invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  used_by uuid REFERENCES users (id) ON DELETE SET NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  amount_cents bigint CHECK (amount_cents IS NULL OR amount_cents >= 0),
  due_day smallint NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  pay_url text CHECK (pay_url IS NULL OR char_length(pay_url) <= 2000),
  autopay boolean NOT NULL DEFAULT false,
  paid_from text CHECK (paid_from IS NULL OR char_length(paid_from) <= 80),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE bills ADD COLUMN IF NOT EXISTS autopay boolean NOT NULL DEFAULT false;
ALTER TABLE bills ADD COLUMN IF NOT EXISTS paid_from text;
ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_paid_from_length;
ALTER TABLE bills ADD CONSTRAINT bills_paid_from_length
  CHECK (paid_from IS NULL OR char_length(paid_from) <= 80);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES bills (id) ON DELETE CASCADE,
  year smallint NOT NULL CHECK (year BETWEEN 2000 AND 3000),
  month smallint NOT NULL CHECK (month BETWEEN 1 AND 12),
  paid_at timestamptz NOT NULL,
  UNIQUE (bill_id, year, month)
);

CREATE TABLE IF NOT EXISTS autopay_skips (
  bill_id uuid NOT NULL REFERENCES bills (id) ON DELETE CASCADE,
  year smallint NOT NULL CHECK (year BETWEEN 2000 AND 3000),
  month smallint NOT NULL CHECK (month BETWEEN 1 AND 12),
  PRIMARY KEY (bill_id, year, month)
);

CREATE TABLE IF NOT EXISTS assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  category text NOT NULL CHECK (category IN (
    'Real estate', 'Vehicles', 'Boats', 'RV-trailer inventory', 'Equipment', 'Investments', 'Other'
  )),
  value_cents bigint NOT NULL CHECK (value_cents >= 0),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_category_check;
ALTER TABLE assets ADD CONSTRAINT assets_category_check CHECK (category IN (
  'Real estate', 'Vehicles', 'Boats', 'RV-trailer inventory', 'Equipment', 'Investments', 'Other'
));

CREATE TABLE IF NOT EXISTS cash_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  balance_cents bigint NOT NULL CHECK (balance_cents >= 0),
  account_kind text,
  apy_bps integer,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cash_accounts ADD COLUMN IF NOT EXISTS account_kind text;
ALTER TABLE cash_accounts ADD COLUMN IF NOT EXISTS apy_bps integer;
ALTER TABLE cash_accounts ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE cash_accounts DROP CONSTRAINT IF EXISTS cash_accounts_kind_check;
ALTER TABLE cash_accounts ADD CONSTRAINT cash_accounts_kind_check
  CHECK (account_kind IS NULL OR account_kind IN ('Checking', 'Savings', 'Cash', 'Money market'));
ALTER TABLE cash_accounts DROP CONSTRAINT IF EXISTS cash_accounts_apy_check;
ALTER TABLE cash_accounts ADD CONSTRAINT cash_accounts_apy_check
  CHECK (apy_bps IS NULL OR (apy_bps >= 0 AND apy_bps <= 10000));
ALTER TABLE cash_accounts DROP CONSTRAINT IF EXISTS cash_accounts_notes_check;
ALTER TABLE cash_accounts ADD CONSTRAINT cash_accounts_notes_check
  CHECK (notes IS NULL OR char_length(notes) <= 500);

CREATE TABLE IF NOT EXISTS liabilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  balance_cents bigint NOT NULL CHECK (balance_cents >= 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE liabilities ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE liabilities DROP CONSTRAINT IF EXISTS liabilities_notes_check;
ALTER TABLE liabilities ADD CONSTRAINT liabilities_notes_check
  CHECK (notes IS NULL OR char_length(notes) <= 500);

CREATE TABLE IF NOT EXISTS net_worth_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  taken_on date NOT NULL UNIQUE,
  assets_cents bigint NOT NULL,
  cash_cents bigint NOT NULL,
  liabilities_cents bigint NOT NULL,
  net_worth_cents bigint NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_flags (
  key text PRIMARY KEY,
  value text NOT NULL
);
`;

const MIGRATE_SQL = `
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'users' AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('owner', 'member', 'family'));

ALTER TABLE users ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_length;
ALTER TABLE users ADD CONSTRAINT users_email_length
  CHECK (email IS NULL OR char_length(email) BETWEEN 3 AND 254);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower
  ON users (lower(email)) WHERE email IS NOT NULL;

ALTER TABLE invites ADD COLUMN IF NOT EXISTS kind text;
UPDATE invites SET kind = 'viewer' WHERE kind IS NULL;
ALTER TABLE invites ALTER COLUMN kind SET DEFAULT 'viewer';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM invites WHERE kind IS NULL) THEN
    ALTER TABLE invites ALTER COLUMN kind SET NOT NULL;
  END IF;
END $$;
ALTER TABLE invites DROP CONSTRAINT IF EXISTS invites_kind_check;
ALTER TABLE invites ADD CONSTRAINT invites_kind_check
  CHECK (kind IN ('viewer', 'family'));

ALTER TABLE bills ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE cash_accounts ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE liabilities ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE net_worth_snapshots ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users (id) ON DELETE CASCADE;

UPDATE bills SET user_id = (SELECT id FROM users WHERE role = 'owner' LIMIT 1)
  WHERE user_id IS NULL AND EXISTS (SELECT 1 FROM users WHERE role = 'owner');
UPDATE assets SET user_id = (SELECT id FROM users WHERE role = 'owner' LIMIT 1)
  WHERE user_id IS NULL AND EXISTS (SELECT 1 FROM users WHERE role = 'owner');
UPDATE cash_accounts SET user_id = (SELECT id FROM users WHERE role = 'owner' LIMIT 1)
  WHERE user_id IS NULL AND EXISTS (SELECT 1 FROM users WHERE role = 'owner');
UPDATE liabilities SET user_id = (SELECT id FROM users WHERE role = 'owner' LIMIT 1)
  WHERE user_id IS NULL AND EXISTS (SELECT 1 FROM users WHERE role = 'owner');
UPDATE net_worth_snapshots SET user_id = (SELECT id FROM users WHERE role = 'owner' LIMIT 1)
  WHERE user_id IS NULL AND EXISTS (SELECT 1 FROM users WHERE role = 'owner');

ALTER TABLE net_worth_snapshots DROP CONSTRAINT IF EXISTS net_worth_snapshots_taken_on_key;
DROP INDEX IF EXISTS net_worth_snapshots_taken_on_key;
CREATE UNIQUE INDEX IF NOT EXISTS net_worth_snapshots_user_taken_on
  ON net_worth_snapshots (user_id, taken_on);

CREATE INDEX IF NOT EXISTS bills_user_id ON bills (user_id);
CREATE INDEX IF NOT EXISTS assets_user_id ON assets (user_id);
CREATE INDEX IF NOT EXISTS cash_accounts_user_id ON cash_accounts (user_id);
CREATE INDEX IF NOT EXISTS liabilities_user_id ON liabilities (user_id);
CREATE INDEX IF NOT EXISTS net_worth_snapshots_user_id ON net_worth_snapshots (user_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM bills WHERE user_id IS NULL)
     AND NOT EXISTS (SELECT 1 FROM assets WHERE user_id IS NULL)
     AND NOT EXISTS (SELECT 1 FROM cash_accounts WHERE user_id IS NULL)
     AND NOT EXISTS (SELECT 1 FROM liabilities WHERE user_id IS NULL)
     AND NOT EXISTS (SELECT 1 FROM net_worth_snapshots WHERE user_id IS NULL)
  THEN
    ALTER TABLE bills ALTER COLUMN user_id SET NOT NULL;
    ALTER TABLE assets ALTER COLUMN user_id SET NOT NULL;
    ALTER TABLE cash_accounts ALTER COLUMN user_id SET NOT NULL;
    ALTER TABLE liabilities ALTER COLUMN user_id SET NOT NULL;
    ALTER TABLE net_worth_snapshots ALTER COLUMN user_id SET NOT NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS email_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  email text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('signup', 'login', 'verify_email')),
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_codes_user_purpose ON email_codes (user_id, purpose, created_at DESC);

CREATE TABLE IF NOT EXISTS pending_auth (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('signup', 'login', 'verify_email')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pending_auth_user_id ON pending_auth (user_id);
CREATE INDEX IF NOT EXISTS pending_auth_expires_at ON pending_auth (expires_at);

CREATE TABLE IF NOT EXISTS trusted_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trusted_devices_user_id ON trusted_devices (user_id);

ALTER TABLE bills ADD COLUMN IF NOT EXISTS starts_on date;

ALTER TABLE bills ADD COLUMN IF NOT EXISTS loan_balance_cents bigint;
ALTER TABLE bills ADD COLUMN IF NOT EXISTS interest_milli_bps integer;
ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_loan_balance_nonneg;
ALTER TABLE bills ADD CONSTRAINT bills_loan_balance_nonneg
  CHECK (loan_balance_cents IS NULL OR loan_balance_cents >= 0);
ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_interest_milli_bps_range;
ALTER TABLE bills ADD CONSTRAINT bills_interest_milli_bps_range
  CHECK (interest_milli_bps IS NULL OR interest_milli_bps >= 0);

ALTER TABLE cash_accounts DROP CONSTRAINT IF EXISTS cash_accounts_kind_check;
ALTER TABLE cash_accounts ADD CONSTRAINT cash_accounts_kind_check
  CHECK (account_kind IS NULL OR account_kind IN ('Checking', 'Savings', 'Cash', 'Money market'));
ALTER TABLE cash_accounts ADD COLUMN IF NOT EXISTS locked boolean NOT NULL DEFAULT false;
ALTER TABLE cash_accounts ADD COLUMN IF NOT EXISTS show_in_business boolean NOT NULL DEFAULT false;
ALTER TABLE cash_accounts ADD COLUMN IF NOT EXISTS account_key text;
CREATE UNIQUE INDEX IF NOT EXISTS cash_accounts_user_key
  ON cash_accounts (user_id, account_key) WHERE account_key IS NOT NULL;

ALTER TABLE assets ADD COLUMN IF NOT EXISTS locked boolean NOT NULL DEFAULT false;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS asset_key text;
CREATE UNIQUE INDEX IF NOT EXISTS assets_user_key
  ON assets (user_id, asset_key) WHERE asset_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS business_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  unit_type text NOT NULL CHECK (unit_type IN (
    'Fifth wheel', 'Travel trailer', 'Toy hauler', 'Motorhome', 'Boat', 'Truck', 'Other'
  )),
  purchase_cents bigint NOT NULL CHECK (purchase_cents >= 0),
  expense_cents bigint NOT NULL DEFAULT 0 CHECK (expense_cents >= 0),
  expected_sale_cents bigint CHECK (expected_sale_cents IS NULL OR expected_sale_cents >= 0),
  share_bps integer NOT NULL DEFAULT 5000 CHECK (share_bps BETWEEN 0 AND 10000),
  status text NOT NULL DEFAULT 'in_stock' CHECK (status IN ('in_stock', 'sold')),
  source text,
  external_id text,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE business_units ADD COLUMN IF NOT EXISTS expense_cents bigint NOT NULL DEFAULT 0;
ALTER TABLE business_units ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE business_units DROP CONSTRAINT IF EXISTS business_units_notes_check;
ALTER TABLE business_units ADD CONSTRAINT business_units_notes_check
  CHECK (notes IS NULL OR char_length(notes) <= 500);
ALTER TABLE business_units DROP CONSTRAINT IF EXISTS business_units_expense_nonneg;
ALTER TABLE business_units ADD CONSTRAINT business_units_expense_nonneg CHECK (expense_cents >= 0);
CREATE INDEX IF NOT EXISTS business_units_user_id ON business_units (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS business_units_user_external
  ON business_units (user_id, source, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS business_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  unit_id uuid REFERENCES business_units (id) ON DELETE SET NULL,
  sold_on date NOT NULL,
  year smallint CHECK (year IS NULL OR year BETWEEN 1900 AND 3000),
  make text NOT NULL CHECK (char_length(make) BETWEEN 1 AND 60),
  model text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 80),
  purchase_cents bigint NOT NULL CHECK (purchase_cents >= 0),
  sale_cents bigint NOT NULL CHECK (sale_cents >= 0),
  sale_type text NOT NULL CHECK (sale_type IN ('retail', 'wholesale')),
  tax_cents bigint CHECK (tax_cents IS NULL OR tax_cents >= 0),
  profit_cents bigint NOT NULL,
  profit_overridden boolean NOT NULL DEFAULT false,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_sales_wholesale_tax CHECK (
    sale_type = 'retail' OR tax_cents IS NULL OR tax_cents = 0
  )
);

CREATE INDEX IF NOT EXISTS business_sales_user_sold_on ON business_sales (user_id, sold_on DESC);

CREATE TABLE IF NOT EXISTS credit_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  charged_on date NOT NULL,
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 80),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  category text NOT NULL CHECK (category IN ('personal', 'business')),
  card_name text CHECK (card_name IS NULL OR char_length(card_name) BETWEEN 1 AND 60),
  bill_id uuid REFERENCES bills (id) ON DELETE SET NULL,
  bill_year smallint,
  bill_month smallint,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS credit_charges_user_charged_on ON credit_charges (user_id, charged_on DESC);
CREATE UNIQUE INDEX IF NOT EXISTS credit_charges_bill_cycle
  ON credit_charges (user_id, bill_id, bill_year, bill_month)
  WHERE bill_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS credit_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  charge_id uuid NOT NULL REFERENCES credit_charges (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  paid_on date NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  cash_account_id uuid NOT NULL REFERENCES cash_accounts (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS credit_payments_charge ON credit_payments (charge_id);

ALTER TABLE payments ADD COLUMN IF NOT EXISTS cash_account_id uuid REFERENCES cash_accounts (id);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS credit_charge_id uuid REFERENCES credit_charges (id);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS funded_cents bigint;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_funded_nonneg;
ALTER TABLE payments ADD CONSTRAINT payments_funded_nonneg
  CHECK (funded_cents IS NULL OR funded_cents >= 0);

`;


const globalForPg = globalThis as unknown as { pool?: pg.Pool };

function sslOption(connectionString: string): pg.PoolConfig["ssl"] {
  if (process.env.DATABASE_SSL === "disable") return undefined;
  try {
    const host = new URL(connectionString).hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") return undefined;
  } catch {
    return undefined;
  }
  return { rejectUnauthorized: true };
}

export function getPool(): pg.Pool {
  if (globalForPg.pool) return globalForPg.pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Use your Neon pooled connection string.",
    );
  }
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 10_000,
    ssl: sslOption(connectionString),
  });
  pool.on("error", (error) => {
    console.error("Database pool error", error);
  });
  globalForPg.pool = pool;
  return pool;
}

export async function closePool(): Promise<void> {
  const pool = globalForPg.pool;
  if (!pool) return;
  globalForPg.pool = undefined;
  await pool.end();
}


pg.types.setTypeParser(1082, (value) => value);

export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The original error is the one to surface.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function applySchema(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(841223)");
    await client.query(SCHEMA_SQL);
    await client.query(MIGRATE_SQL);
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback failures.
    }
    throw error;
  } finally {
    client.release();
  }
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}
