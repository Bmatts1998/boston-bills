import assert from "node:assert/strict";
import { test } from "node:test";
import { EMAIL_CODE_ATTEMPTS } from "../lib/constants.ts";
import { TEST_SEED_JSON } from "./fixtures/seed.ts";

const DB = "postgres://bills:bills@127.0.0.1:5432/bills_test";

async function setup() {
  process.env.DATABASE_URL = DB;
  process.env.SEED_JSON = TEST_SEED_JSON;
  process.env.MAIL_TEST_INBOX = "1";
  delete process.env.OWNER_PASSWORD;
  delete process.env.RESET_OWNER_PASSWORD;

  const { prepareDatabase } = await import("../lib/bootstrap.ts");
  const { getPool } = await import("../lib/db.ts");
  const auth = await import("../lib/auth.ts");
  const bills = await import("../lib/bills.ts");
  const invites = await import("../lib/invites.ts");
  const networth = await import("../lib/networth.ts");
  const mail = await import("../lib/mail.ts");
  const codes = await import("../lib/codes.ts");
  const { NotFoundError, AppError } = await import("../lib/errors.ts");
  const { todayInZone } = await import("../lib/dates.ts");

  await prepareDatabase();
  await getPool().query(`
    TRUNCATE TABLE
      credit_payments, credit_charges, payments, autopay_skips, bills, net_worth_snapshots,
      assets, cash_accounts, liabilities, business_sales, business_units,
      invites, sessions, login_attempts, email_codes, pending_auth, trusted_devices, users, app_flags
    RESTART IDENTITY CASCADE
  `);
  mail.takeTestInbox();

  const ownerRecord = await auth.createOwner("Boston", "harbor-lantern");
  assert.ok(ownerRecord);
  const owner = await auth.userFromSessionToken(await auth.createSession(ownerRecord.id));
  assert.ok(owner);

  async function activate(userId: string, email: string, purpose: "signup" | "login" | "verify_email" = "signup") {
    const verified = await codes.verifyEmailCode(userId, purpose, mail.lastTestCode(email));
    if (purpose !== "login") await auth.markEmailVerified(userId, verified.email);
    return verified;
  }

  return {
    prepareDatabase,
    getPool,
    auth,
    bills,
    invites,
    networth,
    mail,
    codes,
    NotFoundError,
    AppError,
    todayInZone,
    owner,
    activate,
  };
}

test("family budgets stay isolated from the owner, viewers, and each other", async () => {
  const ctx = await setup();
  try {
    const { auth, bills, invites, networth, mail, NotFoundError, todayInZone, owner, activate } = ctx;
    const today = todayInZone();

    const familyInvite = await invites.createInvite(owner, "family");
    assert.equal(familyInvite.kind, "family");
    const familyAccept = await invites.acceptInvite(
      familyInvite.token,
      "Chris",
      "chris-family-pw",
      "chris@example.com",
    );
    await activate(familyAccept.id, "chris@example.com");
    const family = await auth.userFromSessionToken(await auth.createSession(familyAccept.id));
    assert.ok(family);
    assert.equal(family.role, "family");
    assert.equal(auth.canManageBudget(family), true);
    assert.equal(auth.canSeeBills(family), true);

    const familyBills = await bills.listBills(family, today.year, today.month);
    assert.equal(familyBills.length, 0);
    const familyWorth = await networth.loadNetWorth(family);
    assert.equal(familyWorth.assets.length, 0);
    assert.equal(familyWorth.totals.net, 0);

    const ownerBills = await bills.listBills(owner, today.year, today.month);
    assert.ok(ownerBills.length > 0);
    const ownerBillIds = new Set(ownerBills.map((bill) => bill.id));

    await bills.saveBill(family, {
      name: "Family rent",
      amountCents: 120000,
      dueDay: 1,
      payUrl: null,
      autopay: false,
      paidFrom: null,
    });
    await networth.saveAsset(family, {
      name: "Family car",
      category: "Vehicles",
      valueCents: 500000,
      notes: null,
    });

    const familyOnly = await bills.listBills(family, today.year, today.month);
    assert.equal(familyOnly.length, 1);
    assert.equal(familyOnly[0].name, "Family rent");
    assert.equal(ownerBillIds.has(familyOnly[0].id), false);

    const ownerStill = await bills.listBills(owner, today.year, today.month);
    assert.equal(ownerStill.length, ownerBills.length);
    assert.equal(ownerStill.some((bill) => bill.name === "Family rent"), false);
    assert.equal((await networth.loadNetWorth(owner)).assets.some((row) => row.name === "Family car"), false);
    assert.equal((await networth.loadNetWorth(family)).assets.some((row) => row.name === "Family car"), true);
    assert.equal(
      (await networth.loadNetWorth(family)).assets.some((row) => row.name === "House equity"),
      false,
    );

    await assert.rejects(
      () => bills.setBillPaid(family, ownerBills[0].id, true, today.year, today.month),
      NotFoundError,
    );
    await assert.rejects(() => bills.getBill(family, ownerBills[0].id).then((row) => {
      if (!row) throw new NotFoundError();
    }), NotFoundError);
    await assert.rejects(() => invites.createInvite(family, "family"), NotFoundError);

    const viewerInvite = await invites.createInvite(owner, "viewer");
    const viewerAccept = await invites.acceptInvite(
      viewerInvite.token,
      "Alex",
      "alex-preview-pw",
      "alex@example.com",
    );
    await activate(viewerAccept.id, "alex@example.com");
    let viewer = await auth.userFromSessionToken(await auth.createSession(viewerAccept.id));
    assert.ok(viewer);
    assert.equal(viewer.role, "member");
    assert.equal(auth.canSeeBills(viewer), false);
    assert.deepEqual(await bills.listBills(viewer, today.year, today.month), []);

    await invites.setMemberAccess(owner, viewer.id, true);
    viewer = await auth.userFromSessionToken(await auth.createSession(viewerAccept.id));
    assert.ok(viewer);
    const viewed = await bills.listBills(viewer, today.year, today.month);
    assert.equal(viewed.length, ownerStill.length);
    assert.equal(viewed.some((bill) => bill.name === "Family rent"), false);
    await assert.rejects(() => networth.loadNetWorth(viewer), NotFoundError);
    await assert.rejects(() => bills.saveBill(viewer, {
      name: "Nope",
      amountCents: 1,
      dueDay: 1,
      payUrl: null,
      autopay: false,
      paidFrom: null,
    }), NotFoundError);

    const otherInvite = await invites.createInvite(owner, "family");
    const otherAccept = await invites.acceptInvite(
      otherInvite.token,
      "Sam",
      "sam-family-pw",
      "sam@example.com",
    );
    await activate(otherAccept.id, "sam@example.com");
    const other = await auth.userFromSessionToken(await auth.createSession(otherAccept.id));
    assert.ok(other);
    await bills.saveBill(other, {
      name: "Sam phone",
      amountCents: 4000,
      dueDay: 5,
      payUrl: null,
      autopay: false,
      paidFrom: null,
    });
    assert.equal((await bills.listBills(other, today.year, today.month))[0].name, "Sam phone");
    assert.equal((await bills.listBills(family, today.year, today.month)).some((bill) => bill.name === "Sam phone"), false);
    assert.ok(mail.peekTestInbox().length >= 3);

    const existing = await ctx.getPool().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM bills WHERE user_id IS NULL`,
    );
    assert.equal(existing.rows[0].n, 0);
    await ctx.prepareDatabase();
    const still = await bills.listBills(owner, today.year, today.month);
    assert.equal(still.length, ownerStill.length);
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});

test("email codes are hashed, single-use, expiring, and limited, and owner login stays available", async () => {
  const ctx = await setup();
  try {
    const { auth, invites, mail, codes, AppError, owner, activate } = ctx;

    const withoutEmail = await auth.login("Boston", "harbor-lantern", "198.51.100.10");
    assert.equal(withoutEmail.ok, true);
    assert.ok(withoutEmail.ok && "token" in withoutEmail);

    await auth.markEmailVerified(owner.id, "boston@example.com");
    mail.takeTestInbox();
    const challenged = await auth.login("boston@example.com", "harbor-lantern", "198.51.100.11");
    assert.equal(challenged.ok, true);
    assert.ok(challenged.ok && "pendingToken" in challenged);
    assert.match(challenged.emailMasked, /b\*\*\*@example.com/);

    const raw = mail.lastTestCode("boston@example.com");
    assert.match(raw, /^\d{6}$/);
    const stored = await ctx.getPool().query<{ code_hash: string; email: string }>(
      `SELECT code_hash, email FROM email_codes WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [owner.id],
    );
    assert.equal(stored.rows[0].email, "boston@example.com");
    assert.notEqual(stored.rows[0].code_hash, raw);
    assert.equal(stored.rows[0].code_hash.includes(raw), false);

    await assert.rejects(() => codes.verifyEmailCode(owner.id, "login", "000000"), AppError);
    const used = await codes.verifyEmailCode(owner.id, "login", raw);
    assert.equal(used.email, "boston@example.com");
    await assert.rejects(() => codes.verifyEmailCode(owner.id, "login", raw), AppError);

    await ctx.getPool().query(
      `UPDATE email_codes SET created_at = now() - interval '2 minutes' WHERE user_id = $1`,
      [owner.id],
    );
    mail.takeTestInbox();
    const again = await auth.login("Boston", "harbor-lantern", "198.51.100.12");
    assert.ok(again.ok && "pendingToken" in again);
    const loginCode = mail.lastTestCode("boston@example.com");
    const trusted = await auth.issueTrustedDevice(owner.id);
    const trustedLogin = await auth.login(
      "Boston",
      "harbor-lantern",
      "198.51.100.13",
      trusted,
    );
    assert.equal(trustedLogin.ok, true);
    assert.ok(trustedLogin.ok && "token" in trustedLogin);

    await codes.verifyEmailCode(owner.id, "login", loginCode);

    await ctx.getPool().query(
      `UPDATE email_codes SET created_at = now() - interval '2 minutes' WHERE user_id = $1`,
      [owner.id],
    );
    mail.takeTestInbox();
    await codes.sendEmailCode(owner.id, "boston@example.com", "login");
    await assert.rejects(() => codes.sendEmailCode(owner.id, "boston@example.com", "login"), /Wait /);

    const expiredInvite = await invites.createInvite(owner, "family");
    const created = await invites.acceptInvite(
      expiredInvite.token,
      "Jamie",
      "jamie-family-pw",
      "jamie@example.com",
    );
    const expiredCode = mail.lastTestCode("jamie@example.com");
    await ctx.getPool().query(
      `UPDATE email_codes SET expires_at = now() - interval '1 minute' WHERE user_id = $1`,
      [created.id],
    );
    await assert.rejects(() => codes.verifyEmailCode(created.id, "signup", expiredCode), /expired/);

    const attemptInvite = await invites.createInvite(owner, "family");
    const pending = await invites.acceptInvite(
      attemptInvite.token,
      "Riley",
      "riley-family-pw",
      "riley@example.com",
    );
    const good = mail.lastTestCode("riley@example.com");
    for (let i = 0; i < EMAIL_CODE_ATTEMPTS; i += 1) {
      await assert.rejects(() => codes.verifyEmailCode(pending.id, "signup", "111111"), AppError);
    }
    await assert.rejects(() => codes.verifyEmailCode(pending.id, "signup", good), /Too many tries/);

    delete process.env.MAIL_TEST_INBOX;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.MAIL_FROM;
    const fallback = await auth.login("Boston", "harbor-lantern", "198.51.100.14");
    // owner email is verified, but mail is no longer configured, so password login must still work
    assert.equal(fallback.ok, true);
    assert.ok(fallback.ok && "token" in fallback);

    process.env.MAIL_TEST_INBOX = "1";
    const blocked = await invites.createInvite(owner, "viewer");
    delete process.env.MAIL_TEST_INBOX;
    await assert.rejects(
      () => invites.acceptInvite(blocked.token, "Pat", "pat-viewer-pw", "pat@example.com"),
      /Email isn’t set up/,
    );
    process.env.MAIL_TEST_INBOX = "1";
  } finally {
    process.env.MAIL_TEST_INBOX = "1";
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});
