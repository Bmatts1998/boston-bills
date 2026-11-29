import assert from "node:assert/strict";
import { test } from "node:test";
import { LOGIN_ATTEMPT_LIMIT, loadSeedFromEnv } from "../lib/constants.ts";
import { TEST_SEED, TEST_SEED_JSON } from "./fixtures/seed.ts";

test("owner bills, invites, payments, and private net worth", async () => {
  process.env.DATABASE_URL = "postgres://bills:bills@127.0.0.1:5432/bills_test";
  process.env.SEED_JSON = TEST_SEED_JSON;
  process.env.MAIL_TEST_INBOX = "1";
  delete process.env.OWNER_PASSWORD;
  delete process.env.RESET_OWNER_PASSWORD;

  const { prepareDatabase } = await import("../lib/bootstrap.ts");
  const { getPool } = await import("../lib/db.ts");
  const {
    canSeeBills,
    createOwner,
    createSession,
    login,
    markEmailVerified,
    userFromSessionToken,
  } = await import("../lib/auth.ts");
  const { lastTestCode } = await import("../lib/mail.ts");
  const { verifyEmailCode } = await import("../lib/codes.ts");
  const { listBills, saveBill, setBillPaid } = await import("../lib/bills.ts");
  const {
    acceptInvite,
    createInvite,
    findOpenInvite,
    revokeInvite,
    setMemberAccess,
  } = await import("../lib/invites.ts");
  const { NotFoundError } = await import("../lib/errors.ts");
  const { loadNetWorth, saveAsset, saveCash, saveDebt, writeSnapshotFor } = await import(
    "../lib/networth.ts"
  );
  const { clampDay, todayInZone } = await import("../lib/dates.ts");

  try {
  await prepareDatabase();
  await getPool().query(`
    TRUNCATE TABLE
      credit_payments, credit_charges, payments, autopay_skips, bills, net_worth_snapshots,
      assets, cash_accounts, liabilities, business_sales, business_units,
      invites, sessions, login_attempts, email_codes, pending_auth, trusted_devices, users, app_flags
    RESTART IDENTITY CASCADE
  `);

  const ownerRecord = await createOwner("Boston", "harbor-lantern");
  assert.ok(ownerRecord);
  const owner = await userFromSessionToken(await createSession(ownerRecord.id));
  assert.ok(owner);
  assert.equal(owner.role, "owner");
  assert.equal(canSeeBills(owner), true);

  const today = todayInZone();
  const seeded = await listBills(owner, today.year, today.month);
  assert.equal(seeded.length, TEST_SEED.bills.length);
  const byName = (name: string) => {
    const bill = seeded.find((item) => item.name === name);
    assert.ok(bill, name);
    return bill;
  };
  const gym = byName("Gym");
  const rent = byName("Rent");
  const insurance = byName("Insurance");
  const storage = byName("Storage");
  const phone = byName("Phone");
  assert.equal(rent.amountCents, null);
  assert.equal(rent.payUrl, null);
  assert.equal(rent.autopay, false);
  assert.equal(gym.amountCents, 5000);
  assert.equal(gym.dueDay, 15);
  assert.equal(gym.payUrl, "https://example.com/gym");
  assert.equal(gym.autopay, true);
  assert.equal(insurance.autopay, true);
  assert.equal(insurance.paidFrom, "Checking");
  assert.equal(insurance.payUrl, "https://example.com/insurance");
  assert.equal(storage.amountCents, 1000);
  assert.equal(storage.dueDay, 1);
  assert.equal(storage.autopay, true);
  assert.equal(phone.amountCents, 8000);
  assert.equal(phone.dueDay, 21);
  assert.equal(phone.payUrl, "https://example.com/phone");
  assert.equal(phone.autopay, false);
  const dueArrived = (dueDay: number) => clampDay(today.year, today.month, dueDay) <= today.day;
  for (const bill of seeded) {
    if (bill.autopay && dueArrived(bill.dueDay)) assert.ok(bill.paidAt, bill.name);
    if (!bill.autopay) assert.equal(bill.paidAt, null);
  }

  await saveBill(owner, {
    id: rent.id,
    name: "Rent",
    amountCents: 500,
    dueDay: 1,
    payUrl: null,
    autopay: false,
    paidFrom: null,
  });
  assert.equal(await createOwner("Someone", "another-password"), null);
  const kept = (await listBills(owner, today.year, today.month)).find((bill) => bill.id === rent.id);
  assert.equal(kept?.amountCents, 500);
  assert.equal(kept?.name, "Rent");

  const wrong = await login("Boston", "not-the-password", "203.0.113.10");
  assert.equal(wrong.ok, false);
  for (let attempt = 1; attempt < LOGIN_ATTEMPT_LIMIT; attempt += 1) {
    const result = await login("Boston", "still-wrong", "203.0.113.10");
    assert.equal(result.ok, false);
  }
  const locked = await login("Boston", "harbor-lantern", "203.0.113.10");
  assert.equal(locked.ok, false);
  if (!locked.ok) assert.match(locked.error, /Too many tries/);

  const signedIn = await login("Boston", "harbor-lantern", "203.0.113.20");
  assert.equal(signedIn.ok, true);

  await setBillPaid(owner, gym.id, true, today.year, today.month);
  const paid = (await listBills(owner, today.year, today.month)).find((bill) => bill.id === gym.id);
  assert.ok(paid?.paidAt);
  await setBillPaid(owner, gym.id, false, today.year, today.month);
  const undone = (await listBills(owner, today.year, today.month)).find((bill) => bill.id === gym.id);
  assert.equal(undone?.paidAt, null);

  const invite = await createInvite(owner);
  assert.ok(await findOpenInvite(invite.token));
  const member = await acceptInvite(invite.token, "Alex", "alex-preview-pw", "alex@example.com");
  assert.equal(await userFromSessionToken(await createSession(member.id)), null);
  const signup = await verifyEmailCode(member.id, "signup", lastTestCode("alex@example.com"));
  await markEmailVerified(member.id, signup.email);
  const memberUser = await userFromSessionToken(await createSession(member.id));
  assert.ok(memberUser);
  assert.equal(memberUser.role, "member");
  assert.equal(canSeeBills(memberUser), false);
  await assert.rejects(() => acceptInvite(invite.token, "Sam", "another-password", "sam@example.com"), NotFoundError);
  await assert.rejects(() => findOpenInvite("not-a-real-token").then((row) => {
    if (!row) throw new NotFoundError();
  }), NotFoundError);

  await assert.rejects(() => setBillPaid(memberUser, rent.id, true, today.year, today.month), NotFoundError);
  await assert.rejects(() => loadNetWorth(memberUser), NotFoundError);
  await assert.rejects(
    () => saveAsset(memberUser, {
      name: "House",
      category: "Real estate",
      valueCents: 1,
      notes: null,
    }),
    NotFoundError,
  );

  await setMemberAccess(owner, memberUser.id, true);
  const granted = await userFromSessionToken(await createSession(member.id));
  assert.ok(granted);
  assert.equal(canSeeBills(granted), true);
  await assert.rejects(() => setBillPaid(granted, rent.id, true, today.year, today.month), NotFoundError);
  await assert.rejects(() => loadNetWorth(granted), NotFoundError);

  await setMemberAccess(owner, memberUser.id, false);
  const revoked = await userFromSessionToken(await createSession(member.id));
  assert.ok(revoked);
  assert.equal(canSeeBills(revoked), false);

  const second = await createInvite(owner);
  await revokeInvite(owner, second.id);
  await assert.rejects(() => acceptInvite(second.token, "Riley", "riley-password", "riley@example.com"), NotFoundError);

  const expired = await createInvite(owner);
  await getPool().query(`UPDATE invites SET expires_at = now() - interval '1 day' WHERE id = $1`, [
    expired.id,
  ]);
  assert.equal(await findOpenInvite(expired.token), null);

  const seededWorth = await loadNetWorth(owner);
  assert.equal(seededWorth.assets.length, TEST_SEED.assets.length);
  assert.equal(seededWorth.businessShareCents, 500_000);
  assert.equal(seededWorth.totals.assets, 6_000_000 + 500_000);
  assert.equal(seededWorth.totals.spendableCash, 250_000);
  assert.equal(seededWorth.totals.setAside, 0);
  assert.equal(seededWorth.cash.length, 1);
  assert.equal(seededWorth.cash[0].locked, false);
  assert.equal(seededWorth.debts.length, 1);
  assert.equal(seededWorth.debts[0].name, "Car loan");
  assert.equal(seededWorth.debts[0].balanceCents, 100_000);
  assert.equal(seededWorth.debts[0].notes, "Paid $200/month");
  const savings = seededWorth.cash[0];
  assert.equal(savings.name, "Savings");
  assert.equal(savings.balanceCents, 250_000);
  assert.equal(savings.accountKind, "Savings");
  assert.equal(savings.apyBps, 400);
  assert.equal(savings.notes, "rainy day");
  assert.equal(seededWorth.assets.find((asset) => asset.name === "Car")?.category, "Vehicles");
  assert.equal(
    seededWorth.assets.find((asset) => asset.name === "House equity")?.notes,
    "Example note",
  );
  assert.equal(seededWorth.totals.liabilities, 100_000);
  assert.equal(seededWorth.totals.net, 6_000_000 + 500_000 + 250_000 - 100_000);
  assert.equal(await createOwner("Someone", "another-password"), null);
  const stillSeeded = await loadNetWorth(owner);
  assert.equal(stillSeeded.assets.length, TEST_SEED.assets.length);
  assert.equal(stillSeeded.cash.length, 1);
  assert.equal(stillSeeded.debts.length, 1);

  await saveAsset(owner, {
    name: "House",
    category: "Real estate",
    valueCents: 40_000_000,
    notes: "Primary home",
  });
  await saveCash(owner, {
    name: "Checking",
    balanceCents: 820_000,
    accountKind: "Checking",
    apyBps: null,
    notes: null,
  });
  await saveDebt(owner, { name: "Truck loan", balanceCents: 1_800_000, notes: null });
  const worth = await loadNetWorth(owner);
  assert.equal(worth.totals.assets, 6_000_000 + 500_000 + 40_000_000);
  assert.equal(worth.totals.cash, 250_000 + 820_000);
  assert.equal(worth.totals.spendableCash, 250_000 + 820_000);
  assert.equal(worth.totals.liabilities, 100_000 + 1_800_000);
  assert.equal(
    worth.totals.net,
    6_000_000 + 500_000 + 40_000_000 + 250_000 + 820_000 - 100_000 - 1_800_000,
  );
  assert.equal(worth.snapshots.length, 1);

  await getPool().query(`UPDATE net_worth_snapshots SET taken_on = '2026-10-01'`);
  await writeSnapshotFor(owner, { year: 2026, month: 11, day: 29 });
  const history = await loadNetWorth(owner);
  assert.deepEqual(
    history.snapshots.map((row) => row.takenOn),
    ["2026-10-01", "2026-11-29"],
  );
  assert.equal(history.snapshots[1].netWorthCents, history.totals.net);
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});

test("loadSeedFromEnv reads SEED_JSON and rejects invalid payloads", () => {
  const previous = process.env.SEED_JSON;
  delete process.env.SEED_JSON;
  try {
  assert.deepEqual(loadSeedFromEnv(""), { bills: [], assets: [], cash: [], debts: [], businessUnits: [] });
  assert.deepEqual(loadSeedFromEnv(undefined), { bills: [], assets: [], cash: [], debts: [], businessUnits: [] });
  assert.deepEqual(loadSeedFromEnv(TEST_SEED_JSON), TEST_SEED);
  assert.throws(() => loadSeedFromEnv("{"), /not valid JSON/);
  assert.throws(() => loadSeedFromEnv("[]"), /must be an object/);
  assert.throws(
    () => loadSeedFromEnv(JSON.stringify({ bills: [{ name: "Rent" }] })),
    /dueDay/,
  );
  } finally {
    if (previous == null) delete process.env.SEED_JSON;
    else process.env.SEED_JSON = previous;
  }
});
