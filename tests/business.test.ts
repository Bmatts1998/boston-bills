import assert from "node:assert/strict";
import { test } from "node:test";
import { autoProfitCents, ownerShareCents, pooledShareCents, splitUnitName } from "../lib/business-math.ts";
import { TEST_SEED_JSON } from "./fixtures/seed.ts";

const DB = "postgres://bills:bills@127.0.0.1:5432/bills_test";

test("owner share and unit name helpers", () => {
  assert.equal(ownerShareCents(8_479_500, 5000), 4_239_750);
  assert.equal(ownerShareCents(5_770_500, 5000), 2_885_250);
  assert.equal(pooledShareCents([{ amountCents: 1, shareBps: 5000 }, { amountCents: 1, shareBps: 5000 }]), 1);
  assert.equal(ownerShareCents(1, 5000) + ownerShareCents(1, 5000), 2);
  assert.equal(autoProfitCents(30_000_00, 17_610_00), 12_390_00);
  assert.deepEqual(splitUnitName("2017 Keystone Avalanche 370RD"), {
    year: 2017,
    make: "Keystone",
    model: "Avalanche 370RD",
  });
  assert.deepEqual(splitUnitName("Ford F-550"), {
    year: null,
    make: "Ford",
    model: "F-550",
  });
});

async function setup() {
  process.env.DATABASE_URL = DB;
  process.env.SEED_JSON = TEST_SEED_JSON;
  process.env.MAIL_TEST_INBOX = "1";
  delete process.env.OWNER_PASSWORD;
  delete process.env.RESET_OWNER_PASSWORD;

  const { prepareDatabase } = await import("../lib/bootstrap.ts");
  const { getPool } = await import("../lib/db.ts");
  const auth = await import("../lib/auth.ts");
  const business = await import("../lib/business.ts");
  const invites = await import("../lib/invites.ts");
  const networth = await import("../lib/networth.ts");
  const mail = await import("../lib/mail.ts");
  const codes = await import("../lib/codes.ts");
  const { NotFoundError } = await import("../lib/errors.ts");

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

  return { getPool, auth, business, invites, networth, mail, NotFoundError, owner, activate };
}

test("owner business units feed net worth, stay hidden from family and viewers, and can be sold into the sales log", async () => {
  const ctx = await setup();
  try {
    const { auth, business, invites, networth, NotFoundError, owner, activate } = ctx;

    const data = await business.loadBusiness(owner);
    assert.equal(data.inStock.length, 1);
    assert.equal(data.inStock[0].name, "Demo trailer");
    assert.equal(data.inStock[0].expenseCents, 0);
    assert.equal(data.inStock[0].costBasisCents, 1_000_000);
    assert.equal(data.totals.shareOfCostCents, 500_000);
    assert.equal(data.totals.shareOfExpectedProfitCents, 300_000);
    assert.equal(data.sales.length, 0);

    const worth = await networth.loadNetWorth(owner);
    assert.equal(worth.businessShareCents, 500_000);
    assert.equal(worth.totals.assets, 6_000_000 + 500_000);

    const familyInvite = await invites.createInvite(owner, "family");
    const familyAccept = await invites.acceptInvite(
      familyInvite.token,
      "Chris",
      "chris-family-pw",
      "chris@example.com",
    );
    await activate(familyAccept.id, "chris@example.com");
    const family = await auth.userFromSessionToken(await auth.createSession(familyAccept.id));
    assert.ok(family);

    const viewerInvite = await invites.createInvite(owner, "viewer");
    const viewerAccept = await invites.acceptInvite(
      viewerInvite.token,
      "Alex",
      "alex-viewer-pw",
      "alex@example.com",
    );
    await activate(viewerAccept.id, "alex@example.com");
    const viewer = await auth.userFromSessionToken(await auth.createSession(viewerAccept.id));
    assert.ok(viewer);

    await assert.rejects(() => business.loadBusiness(family), NotFoundError);
    await assert.rejects(() => business.loadBusiness(viewer), NotFoundError);
    await assert.rejects(
      () =>
        business.saveUnit(family, {
          name: "Family trailer",
          unitType: "Travel trailer",
          purchaseCents: 1000,
          expenseCents: 0,
          expectedSaleCents: 2000,
          shareBps: 5000,
          status: "in_stock",
        }),
      NotFoundError,
    );
    await assert.rejects(
      () =>
        business.saveSale(viewer, {
          soldOn: "2026-11-01",
          year: 2020,
          make: "Test",
          model: "Unit",
          purchaseCents: 1000,
          saleCents: 2000,
          saleType: "retail",
          taxCents: 100,
        }),
      NotFoundError,
    );

    const familyWorth = await networth.loadNetWorth(family);
    assert.equal(familyWorth.businessShareCents, 0);
    assert.equal(familyWorth.totals.net, 0);

    const unit = data.inStock[0];
    await business.saveUnit(
      owner,
      {
        id: unit.id,
        name: unit.name,
        unitType: unit.unitType,
        purchaseCents: unit.purchaseCents,
        expenseCents: unit.expenseCents,
        expectedSaleCents: unit.expectedSaleCents,
        shareBps: unit.shareBps,
        status: "sold",
      },
      {
        soldOn: "2026-11-20",
        year: 2021,
        make: "Demo",
        model: "Trailer",
        purchaseCents: unit.purchaseCents,
        saleCents: unit.expectedSaleCents ?? 0,
        saleType: "retail",
        taxCents: 800_00,
      },
    );

    const after = await business.loadBusiness(owner);
    assert.equal(after.inStock.length, 0);
    assert.equal(after.totals.shareOfCostCents, 0);
    assert.equal(after.sales.length, 1);
    assert.equal(after.sales[0].saleType, "retail");
    assert.equal(after.sales[0].profitCents, 600_000);
    assert.equal(after.sales[0].profitOverridden, false);
    assert.equal(after.sales[0].taxCents, 800_00);
    assert.equal(after.yearTotals.length, 1);
    assert.equal(after.yearTotals[0].year, 2026);
    assert.equal(after.yearTotals[0].salesCents, 1_600_000);
    assert.equal(after.yearTotals[0].profitCents, 600_000);
    assert.equal(after.yearTotals[0].taxCents, 800_00);
    assert.equal(after.yearTotals[0].wholesaleCount, 0);

    const afterWorth = await networth.loadNetWorth(owner);
    assert.equal(afterWorth.businessShareCents, 0);
    assert.equal(afterWorth.totals.assets, 6_000_000);

    const wholesaleId = await business.addSaleForOwner({
      soldOn: "2026-06-02",
      year: 2019,
      make: "Demo",
      model: "Wholesale",
      purchaseCents: 200_000,
      saleCents: 250_000,
      saleType: "wholesale",
      taxCents: 999,
      profitCents: 40_000,
    });
    const wholesale = await business.getSale(owner, wholesaleId);
    assert.equal(wholesale.saleType, "wholesale");
    assert.equal(wholesale.taxCents, null);
    assert.equal(wholesale.profitCents, 40_000);
    assert.equal(wholesale.profitOverridden, true);

    const years = await business.loadBusiness(owner);
    assert.equal(years.sales[0].soldOn, "2026-11-20");
    assert.equal(years.yearTotals[0].wholesaleCount, 1);
    assert.equal(years.yearTotals[0].wholesaleCents, 250_000);
    assert.equal(years.yearTotals[0].taxCents, 800_00);
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});

test("locked cash stays in net worth but out of spendable cash", async () => {
  const ctx = await setup();
  try {
    const { networth, owner } = ctx;
    await networth.saveCash(owner, {
      name: "Emergency",
      balanceCents: 200_000,
      accountKind: "Savings",
      apyBps: null,
      notes: "do not touch",
      locked: true,
    });
    const worth = await networth.loadNetWorth(owner);
    const emergency = worth.cash.find((row) => row.name === "Emergency");
    assert.ok(emergency?.locked);
    assert.equal(worth.totals.cash, 250_000 + 200_000);
    assert.equal(worth.totals.spendableCash, 250_000);
    assert.equal(worth.totals.setAside, 200_000);
    assert.equal(worth.totals.net, 6_000_000 + 500_000 + 250_000 + 200_000 - 100_000);
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});

test("cost basis is purchase plus expenses and changes the owner share and expected profit", async () => {
  const ctx = await setup();
  try {
    const { business, networth, owner } = ctx;
    const existing = (await business.loadBusiness(owner)).inStock[0];
    await business.saveUnit(owner, {
      id: existing.id,
      name: existing.name,
      unitType: existing.unitType,
      purchaseCents: 10_000_00,
      expenseCents: 1_533_35,
      expectedSaleCents: 16_000_00,
      shareBps: 5000,
      status: "in_stock",
    });
    const data = await business.loadBusiness(owner);
    const unit = data.inStock[0];
    assert.equal(unit.costBasisCents, 11_533_35);
    assert.equal(unit.shareOfCostCents, 5_766_68); // 1153335 / 2 rounded
    assert.equal(data.totals.costBasisCents, 11_533_35);
    assert.equal(data.totals.shareOfCostCents, 5_766_68);
    assert.equal(data.totals.expectedProfitCents, 16_000_00 - 11_533_35);
    assert.equal(data.totals.shareOfExpectedProfitCents, ownerShareCents(16_000_00 - 11_533_35, 5000));
    const worth = await networth.loadNetWorth(owner);
    assert.equal(worth.businessShareCents, 5_766_68);
  } finally {
    const { closePool } = await import("../lib/db.ts");
    await closePool();
  }
});
