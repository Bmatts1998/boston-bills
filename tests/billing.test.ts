import assert from "node:assert/strict";
import { test } from "node:test";
import { billStatus, nextDueDate, nextDueKey, presentBills, summarize } from "../lib/billing.ts";
import { chartCoordinates } from "../lib/chart.ts";
import { daysInMonth } from "../lib/dates.ts";
import { sessionCookieOptions } from "../lib/auth.ts";
import { isBlockedSignupPath } from "../lib/http.ts";
import { formatInterestRate } from "../lib/money.ts";
import { parseAmountToCents, parseInterestMilliBps, parsePayUrl } from "../lib/validators.ts";

test("interest rate stores 6.625 percent as milli-bps", () => {
  assert.equal(parseInterestMilliBps("6.625"), 6625);
  assert.equal(parseInterestMilliBps("6.625%"), 6625);
  assert.equal(formatInterestRate(6625), "6.625%");
  assert.equal(parseInterestMilliBps(""), null);
});

test("bill status follows the current month", () => {
  const today = { year: 2026, month: 3, day: 10 };
  assert.equal(billStatus(1, false, today), "overdue");
  assert.equal(billStatus(12, false, today), "due_soon");
  assert.equal(billStatus(20, false, today), "upcoming");
  assert.equal(billStatus(1, true, today), "paid");
  assert.equal(billStatus(10, false, today), "due_soon");
});

test("due day 31 clamps in February", () => {
  assert.equal(daysInMonth(2027, 2), 28);
  assert.equal(daysInMonth(2028, 2), 29);
  const feb28 = { year: 2027, month: 2, day: 28 };
  assert.equal(billStatus(31, false, feb28), "due_soon");
  const feb1 = { year: 2027, month: 2, day: 1 };
  assert.equal(billStatus(31, false, feb1), "upcoming");
});

test("unpaid bills sort before paid bills by next due date", () => {
  const today = { year: 2026, month: 3, day: 10 };
  const sorted = presentBills(
    [
      { name: "Paid early", dueDay: 5, amountCents: 100, paid: true },
      { name: "Later", dueDay: 20, amountCents: 100, paid: false },
      { name: "Soon", dueDay: 12, amountCents: null, paid: false },
      { name: "Late", dueDay: 1, amountCents: 100, paid: false },
    ],
    today,
  );
  assert.deepEqual(
    sorted.map((bill) => bill.name),
    ["Late", "Soon", "Later", "Paid early"],
  );
  assert.ok(nextDueKey(5, true, today) > nextDueKey(20, false, today));
});

test("summary skips blank amounts", () => {
  const today = { year: 2026, month: 11, day: 29 };
  const bills = presentBills(
    [
      { name: "Gym", dueDay: 15, amountCents: 5000, paid: true },
      { name: "Rent", dueDay: 1, amountCents: null, paid: false },
    ],
    today,
  );
  const summary = summarize(bills);
  assert.equal(summary.due, 5000);
  assert.equal(summary.paid, 5000);
  assert.equal(summary.left, 0);
  assert.equal(summary.missing, 1);
  assert.equal(summary.next?.name, "Rent");
});

test("amounts and pay links are strict", () => {
  assert.equal(parseAmountToCents(""), null);
  assert.equal(parseAmountToCents("$1,150.50"), 115050);
  assert.throws(() => parseAmountToCents("-5"));
  assert.equal(parsePayUrl(""), null);
  assert.throws(() => parsePayUrl("javascript:alert(1)"));
  assert.equal(parsePayUrl("https://example.com/pay"), "https://example.com/pay");
});

test("signup paths are blocked and cookies are httpOnly", () => {
  assert.equal(isBlockedSignupPath("/signup"), true);
  assert.equal(isBlockedSignupPath("/api/register"), true);
  assert.equal(isBlockedSignupPath("/invite"), true);
  assert.equal(isBlockedSignupPath("/invite/abc"), false);
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";
  assert.equal(sessionCookieOptions().httpOnly, true);
  assert.equal(sessionCookieOptions().sameSite, "lax");
  assert.equal(sessionCookieOptions().secure, false);
  process.env.NODE_ENV = "production";
  assert.equal(sessionCookieOptions().secure, true);
  process.env.NODE_ENV = previous;
});

test("chart keeps a flat line and puts larger values higher", () => {
  const flat = chartCoordinates([100, 100]);
  assert.equal(flat[0].y, flat[1].y);
  assert.ok(Number.isFinite(flat[0].y));
  const rising = chartCoordinates([0, 100]);
  assert.ok(rising[1].y < rising[0].y);
});

test("new bills are not overdue for a cycle before they started", () => {
  const today = { year: 2026, month: 11, day: 29 };
  const started = { year: 2026, month: 11, day: 29 };

  assert.equal(billStatus(1, false, today, started), "upcoming");
  assert.deepEqual(nextDueDate(1, false, today, started), { year: 2026, month: 12, day: 1 });
  assert.equal(nextDueKey(1, false, today, started), 20261201);

  assert.equal(billStatus(15, false, today, started), "upcoming");
  assert.deepEqual(nextDueDate(15, false, today, started), { year: 2026, month: 12, day: 15 });

  assert.equal(billStatus(30, false, today, started), "due_soon");
  assert.deepEqual(nextDueDate(30, false, today, started), { year: 2026, month: 11, day: 30 });

  assert.equal(billStatus(1, false, today, null), "overdue");
  assert.equal(billStatus(1, true, today, null), "paid");

  const bills = presentBills(
    [
      { name: "New membership", dueDay: 1, amountCents: 2000, paid: false, startsOn: "2026-11-29" },
      { name: "Existing", dueDay: 1, amountCents: 1000, paid: true },
    ],
    today,
  );
  const blink = bills.find((bill) => bill.name === "New membership");
  const existing = bills.find((bill) => bill.name === "Existing");
  assert.ok(blink && existing);
  assert.equal(existing.status, "paid");
  assert.equal(blink.status, "upcoming");
  assert.deepEqual(blink.nextDue, { year: 2026, month: 12, day: 1 });
  const summary = summarize(bills);
  assert.equal(summary.due, 1000);
  assert.equal(summary.paid, 1000);
  assert.equal(summary.left, 0);
  assert.equal(summary.next?.name, "New membership");
});
