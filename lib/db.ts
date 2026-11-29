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
  CHECK (account_kind IS NULL OR account_kind IN ('Checking', 'Savings', 'Cash'));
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
