import assert from "node:assert/strict";
import { test } from "node:test";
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
  const cards = await import("../lib/cards.ts");
  const invites = await import("../lib/invites.ts");
  const networth = await import("../lib/networth.ts");
  const mail = await import("../lib/mail.ts");
  const codes = await import("../lib/codes.ts");
  const { AppError, NotFoundError } = await import("../lib/errors.ts");
  const { isoDate, todayInZone } = await import("../lib/dates.ts");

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

  async function activate(userId: string, email: string) {
    const verified = await codes.verifyEmailCode(userId, "signup", mail.lastTestCode(email));
    await auth.markEmailVerified(userId, verified.email);
  }

  return {
    getPool,
    auth,
    bills,
    cards,
    invites,
    networth,
    AppError,
    NotFoundError,
    owner,
    activate,
    isoDate,
    todayInZone,
  };
}

test("card charges start empty, add unpaid debt, and payments move cash without changing net", async () => {
  const ctx = await setup();
  try {
    const { cards, networth, owner, isoDate, todayInZone, AppError, NotFoundError } = ctx;
    const empty = await cards.loadCards(owner);
    assert.equal(empty.unpaid.length, 0);
    assert.equal(empty.paid.length, 0);
    assert.equal(empty.unpaidTotalCents, 0);

    const before = await networth.loadNetWorth(owner);
    assert.equal(before.cardDebtCents, 0);
    const savings = before.cash.find((row) => row.name === "Savings");
    assert.ok(savings);

    const chargeId = await cards.saveCharge(owner, {
      chargedOn: isoDate(todayInZone()),
      description: "Hardware store",
      amountCents: 4000,
      category: "business",
      cardName: "Visa",
    });
    const unpaid = await cards.loadCards(owner);
    assert.equal(unpaid.unpaid.length, 1);
    assert.equal(unpaid.unpaid[0].id, chargeId);
    assert.equal(unpaid.unpaidBusinessCents, 4000);
    assert.equal(unpaid.unpaidPersonalCents, 0);

    const withDebt = await networth.loadNetWorth(owner);
    assert.equal(withDebt.cardDebtCents, 4000);
    assert.equal(withDebt.totals.liabilities, before.totals.liabilities + 4000);
    assert.equal(withDebt.totals.net, before.totals.net - 4000);
    assert.equal(withDebt.totals.cash, before.totals.cash);

    await cards.recordChargePayment(owner, {
      chargeId,
      amountCents: 1500,
      paidOn: isoDate(todayInZone()),
      accountId: savings.id,
    });
    const partial = await cards.loadCards(owner);
    assert.equal(partial.unpaid[0].unpaidCents, 2500);
    const afterPartial = await networth.loadNetWorth(owner);
    assert.equal(afterPartial.cardDebtCents, 2500);
    assert.equal(afterPartial.totals.cash, before.totals.cash - 1500);
    assert.equal(afterPartial.totals.net, before.totals.net - 4000);

    await cards.recordChargePayment(owner, {
      chargeId,
      amountCents: 2500,
      paidOn: isoDate(todayInZone()),
      accountId: savings.id,
    });
    const settled = await cards.loadCards(owner);
    assert.equal(settled.unpaid.length, 0);
    assert.equal(settled.paid.length, 1);
    const afterPaid = await networth.loadNetWorth(owner);
    assert.equal(afterPaid.cardDebtCents, 0);
    assert.equal(afterPaid.totals.cash, before.totals.cash - 4000);
    assert.equal(afterPaid.totals.net, before.totals.net - 4000);

    await assert.rejects(
      () =>
        cards.recordChargePayment(owner, {
          chargeId,
          amountCents: 1,
          paidOn: isoDate(todayInZone()),
          accountId: savings.id,
        }),
      AppError,
    );

    await assert.rejects(() => cards.deleteCharge(owner, chargeId), AppError);

    const familyInvite = await ctx.invites.createInvite(owner, "family");
    const familyAccept = await ctx.invites.acceptInvite(
      familyInvite.token,
      "Chris",
      "chris-family-pw",
      "chris@example.com",
    );
    await ctx.activate(familyAccept.id, "chris@example.com");
    const family = await ctx.auth.userFromSessionToken(await ctx.auth.createSession(familyAccept.id));
    assert.ok(family);
    const familyCards = await cards.loadCards(family);
    assert.equal(familyCards.unpaid.length, 0);
    await assert.rejects(() => cards.getCharge(family, chargeId), NotFoundError);

    const viewerInvite = await ctx.invites.createInvite(owner, "viewer");
    const viewerAccept = await ctx.invites.acceptInvite(
      viewerInvite.token,
      "Alex",
      "alex-viewer-pw",
      "alex@example.com",
    );
    await ctx.activate(viewerAccept.id, "alex@example.com");
    const viewer = await ctx.auth.userFromSessionToken(await ctx.auth.createSession(viewerAccept.id));
    assert.ok(viewer);
    await assert.rejects(() => cards.loadCards(viewer), NotFoundError);
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});

test("marking a bill paid deducts from the chosen account or creates a card charge, and undo restores it", async () => {
  const ctx = await setup();
  try {
    const { bills, cards, networth, owner, todayInZone, AppError } = ctx;
    const today = todayInZone();
    await networth.saveCash(owner, {
      name: "Personal checking",
      balanceCents: 10_000,
      accountKind: "Checking",
      apyBps: null,
      notes: null,
    });
    const accounts = await cards.listPayFromAccounts(owner.id);
    const checking = accounts.find((row) => row.name === "Personal checking");
    assert.ok(checking);

    const phone = (await bills.listBills(owner, today.year, today.month)).find((row) => row.name === "Phone");
    assert.ok(phone);
    const before = await networth.loadNetWorth(owner);

    await bills.setBillPaid(owner, phone.id, true, today.year, today.month, checking.id);
    const afterPay = await networth.loadNetWorth(owner);
    assert.equal(afterPay.totals.cash, before.totals.cash - 8000);
    assert.equal(afterPay.cardDebtCents, 0);
    const checkingAfter = (await cards.listPayFromAccounts(owner.id)).find(
      (row) => row.name === "Personal checking",
    );
    assert.equal(checkingAfter?.balanceCents, 2000);
    const paidPhone = (await bills.listBills(owner, today.year, today.month)).find((row) => row.name === "Phone");
    assert.ok(paidPhone?.paidAt);
    assert.equal(paidPhone.amountCents, 8000);
    assert.equal(paidPhone.fundedFrom, "Personal checking");

    await bills.setBillPaid(owner, phone.id, false, today.year, today.month);
    const afterUndo = await networth.loadNetWorth(owner);
    assert.equal(afterUndo.totals.cash, before.totals.cash);
    assert.equal(
      (await cards.listPayFromAccounts(owner.id)).find((row) => row.name === "Personal checking")
        ?.balanceCents,
      10_000,
    );

    await bills.setBillPaid(owner, phone.id, true, today.year, today.month, cards.CREDIT_CARD_PAY_FROM);
    const charged = await cards.loadCards(owner);
    assert.equal(charged.unpaid.length, 1);
    assert.equal(charged.unpaid[0].description, "Phone");
    assert.equal(charged.unpaid[0].amountCents, 8000);
    assert.equal(charged.unpaid[0].category, "personal");
    const withCard = await networth.loadNetWorth(owner);
    assert.equal(withCard.cardDebtCents, 8000);
    assert.equal(withCard.totals.cash, before.totals.cash);

    await bills.setBillPaid(owner, phone.id, false, today.year, today.month);
    assert.equal((await cards.loadCards(owner)).unpaid.length, 0);
    assert.equal((await networth.loadNetWorth(owner)).cardDebtCents, 0);

    await networth.saveCash(owner, {
      name: "Tiny account",
      balanceCents: 100,
      accountKind: "Checking",
      apyBps: null,
      notes: null,
    });
    const tiny = (await cards.listPayFromAccounts(owner.id)).find((row) => row.name === "Tiny account");
    assert.ok(tiny);
    await assert.rejects(
      () => bills.setBillPaid(owner, phone.id, true, today.year, today.month, tiny.id),
      AppError,
    );
    const phoneAgain = (await bills.listBills(owner, today.year, today.month)).find(
      (row) => row.name === "Phone",
    );
    assert.equal(phoneAgain?.paidAt, null);
    assert.equal(
      (await cards.listPayFromAccounts(owner.id)).find((row) => row.name === "Tiny account")
        ?.balanceCents,
      100,
    );
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});

test("autopay funds new payments from paid_from, is not retroactive, and does not double-deduct", async () => {
  const ctx = await setup();
  try {
    const { getPool, bills, cards, networth, owner, todayInZone } = ctx;
    const today = todayInZone();
    await networth.saveCash(owner, {
      name: "Business checking",
      balanceCents: 50_000,
      accountKind: "Checking",
      apyBps: null,
      notes: null,
    });
    const businessChecking = (await cards.listPayFromAccounts(owner.id)).find(
      (row) => row.name === "Business checking",
    );
    assert.ok(businessChecking);

    await bills.saveBill(owner, {
      name: "Massage Envy",
      amountCents: 8500,
      dueDay: today.day,
      payUrl: null,
      autopay: true,
      paidFrom: "Credit card",
    });
    await bills.saveBill(owner, {
      name: "Shop utilities",
      amountCents: 3000,
      dueDay: today.day,
      payUrl: null,
      autopay: true,
      paidFrom: "Business checking",
    });

    // Existing payment without funding columns must stay untouched.
    await bills.saveBill(owner, {
      name: "Old dues",
      amountCents: 2000,
      dueDay: today.day,
      payUrl: null,
      autopay: true,
      paidFrom: "Business checking",
    });
    const oldRow = await getPool().query<{ id: string }>(
      `SELECT id FROM bills WHERE user_id = $1 AND name = 'Old dues'`,
      [owner.id],
    );
    const old = oldRow.rows[0];
    assert.ok(old);
    // Insert a pre-existing unfunded payment before the first current-month applyAutopay.
    await getPool().query(
      `INSERT INTO payments (bill_id, year, month, paid_at)
       VALUES ($1, $2, $3, now())`,
      [old.id, today.year, today.month],
    );
    const cashBefore = (await cards.listPayFromAccounts(owner.id)).find(
      (row) => row.name === "Business checking",
    )?.balanceCents;
    assert.equal(cashBefore, 50_000);

    await bills.applyAutopay(owner.id, today.year, today.month, today);
    await bills.applyAutopay(owner.id, today.year, today.month, today);

    const cardData = await cards.loadCards(owner);
    const envy = cardData.unpaid.filter((row) => row.description === "Massage Envy");
    assert.equal(envy.length, 1);
    assert.equal(envy[0].amountCents, 8500);
    assert.equal(envy[0].category, "personal");

    const cashAfter = (await cards.listPayFromAccounts(owner.id)).find(
      (row) => row.name === "Business checking",
    )?.balanceCents;
    assert.equal(cashAfter, 47_000);

    const oldPayment = await getPool().query<{
      funded_cents: string | null;
      cash_account_id: string | null;
      credit_charge_id: string | null;
    }>(
      `SELECT funded_cents::text, cash_account_id, credit_charge_id FROM payments WHERE bill_id = $1`,
      [old.id],
    );
    assert.equal(oldPayment.rows[0].funded_cents, null);
    assert.equal(oldPayment.rows[0].cash_account_id, null);
    assert.equal(oldPayment.rows[0].credit_charge_id, null);

    const worth = await networth.loadNetWorth(owner);
    assert.equal(worth.cardDebtCents, 8500);

    // Undo Massage Envy removes the charge and does not touch business checking.
    const envyBill = (await bills.listBills(owner, today.year, today.month)).find(
      (row) => row.name === "Massage Envy",
    );
    assert.ok(envyBill?.paidAt);
    await bills.setBillPaid(owner, envyBill.id, false, today.year, today.month);
    assert.equal((await cards.loadCards(owner)).unpaid.length, 0);
    assert.equal((await networth.loadNetWorth(owner)).cardDebtCents, 0);
    assert.equal(
      (await cards.listPayFromAccounts(owner.id)).find((row) => row.name === "Business checking")
        ?.balanceCents,
      47_000,
    );
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});

test("listBills still loads when an autopay bill cannot be funded", async () => {
  const ctx = await setup();
  try {
    const { bills, networth, owner, todayInZone } = ctx;
    const today = todayInZone();
    await networth.saveCash(owner, {
      name: "Business checking",
      balanceCents: 31_053,
      accountKind: "Checking",
      apyBps: null,
      notes: null,
    });
    await bills.saveBill(owner, {
      name: "Policy premium",
      amountCents: 40_896,
      dueDay: today.day,
      payUrl: null,
      autopay: true,
      paidFrom: "Business checking",
    });
    const listed = await bills.listBills(owner, today.year, today.month, today);
    const insurance = listed.find((row) => row.name === "Policy premium");
    assert.ok(insurance);
    assert.equal(insurance.amountCents, 40_896);
    assert.equal(insurance.paidAt, null);
    assert.equal(
      (await (await import("../lib/cards.ts")).listPayFromAccounts(owner.id)).find(
        (row) => row.name === "Business checking",
      )?.balanceCents,
      31_053,
    );
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});

test("listBills shows the cycle amount, paid status, funding account, and loan fields", async () => {
  const ctx = await setup();
  try {
    const { bills, cards, networth, owner, todayInZone } = ctx;
    const today = todayInZone();
    await networth.saveCash(owner, {
      name: "Business money market",
      balanceCents: 5_000_000,
      accountKind: "Money market",
      apyBps: null,
      notes: null,
    });
    const mm = (await cards.listPayFromAccounts(owner.id)).find((row) => row.name === "Business money market");
    assert.ok(mm);
    await bills.saveBill(owner, {
      name: "House payment",
      amountCents: 353_479,
      dueDay: today.day,
      payUrl: null,
      autopay: false,
      paidFrom: "Personal checking",
      loanBalanceCents: 47_783_418,
      interestMilliBps: 6625,
    });
    const unpaid = (await bills.listBills(owner, today.year, today.month)).find(
      (row) => row.name === "House payment",
    );
    assert.ok(unpaid);
    assert.equal(unpaid.amountCents, 353_479);
    assert.equal(unpaid.loanBalanceCents, 47_783_418);
    assert.equal(unpaid.interestMilliBps, 6625);
    assert.equal(unpaid.paidAt, null);
    assert.equal(unpaid.fundedFrom, null);

    await bills.setBillPaid(owner, unpaid.id, true, today.year, today.month, mm.id);
    const paid = (await bills.listBills(owner, today.year, today.month)).find(
      (row) => row.name === "House payment",
    );
    assert.ok(paid?.paidAt);
    assert.equal(paid.amountCents, 353_479);
    assert.equal(paid.fundedFrom, "Business money market");
    assert.equal(paid.loanBalanceCents, 47_783_418);
    assert.equal(
      (await cards.listPayFromAccounts(owner.id)).find((row) => row.name === "Business money market")
        ?.balanceCents,
      5_000_000 - 353_479,
    );
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});

test("default pay-from matches the bill paid from field", () => {
  const accounts = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Personal checking",
      balanceCents: 1,
      accountKey: "personal_checking",
      locked: false,
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Business checking",
      balanceCents: 1,
      accountKey: "business_checking",
      locked: false,
    },
  ];
  return import("../lib/cards.ts").then((cards) => {
    assert.equal(cards.defaultPayFromValue(accounts, "Credit card"), cards.CREDIT_CARD_PAY_FROM);
    assert.equal(cards.defaultPayFromValue(accounts, "Business checking"), accounts[1].id);
    assert.equal(cards.defaultPayFromValue(accounts, "personal_checking"), accounts[0].id);
    assert.equal(cards.defaultPayFromValue(accounts, "Something else"), "");
  });
});

test("applySchema still works when a money market account exists", async () => {
  const ctx = await setup();
  try {
    const { networth, owner } = ctx;
    await networth.saveCash(owner, {
      name: "Business money market",
      balanceCents: 1000,
      accountKind: "Money market",
      apyBps: null,
      notes: null,
    });
    const { applySchema } = await import("../lib/db.ts");
    await applySchema();
    const worth = await networth.loadNetWorth(owner);
    assert.equal(worth.cash.some((row) => row.accountKind === "Money market"), true);
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});
