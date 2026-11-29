import type { SeedData } from "../../lib/constants.ts";

/** Generic first-run data used only by tests. Not personal. */
export const TEST_SEED: SeedData = {
  bills: [
    { name: "Rent", dueDay: 1, amountCents: null, payUrl: null, autopay: false, paidFrom: null },
    {
      name: "Gym",
      dueDay: 15,
      amountCents: 5000,
      payUrl: "https://example.com/gym",
      autopay: true,
      paidFrom: null,
    },
    {
      name: "Insurance",
      dueDay: 1,
      amountCents: 12000,
      payUrl: "https://example.com/insurance",
      autopay: true,
      paidFrom: "Checking",
    },
    {
      name: "Phone",
      dueDay: 21,
      amountCents: 8000,
      payUrl: "https://example.com/phone",
      autopay: false,
      paidFrom: null,
    },
    { name: "Storage", dueDay: 1, amountCents: 1000, payUrl: null, autopay: true, paidFrom: null },
  ],
  assets: [
    { name: "Car", category: "Vehicles", valueCents: 1_000_000, notes: null, locked: false, assetKey: null },
    { name: "House equity", category: "Real estate", valueCents: 5_000_000, notes: "Example note", locked: false, assetKey: null },
  ],
  cash: [
    {
      name: "Savings",
      balanceCents: 250_000,
      accountKind: "Savings",
      apyBps: 400,
      notes: "rainy day",
      locked: false,
      showInBusiness: false,
      accountKey: null,
    },
  ],
  debts: [{ name: "Car loan", balanceCents: 100_000, notes: "Paid $200/month" }],
  businessUnits: [
    {
      name: "Demo trailer",
      unitType: "Travel trailer",
      purchaseCents: 10_000_00,
      expenseCents: 0,
      expectedSaleCents: 16_000_00,
      shareBps: 5000,
      status: "in_stock",
      notes: null,
    },
  ],
};

export const TEST_SEED_JSON = JSON.stringify(TEST_SEED);
