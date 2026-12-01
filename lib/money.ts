const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const wholeMoney = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatMoney(cents: number | null, blank = "—"): string {
  if (cents == null) return blank;
  if (cents % 100 === 0) return wholeMoney.format(cents / 100);
  return money.format(cents / 100);
}

export function formatApy(bps: number | null): string | null {
  if (bps == null) return null;
  const whole = Math.floor(bps / 100);
  const fraction = bps % 100;
  if (fraction === 0) return `${whole}%`;
  const text = `${whole}.${String(fraction).padStart(2, "0")}`.replace(/0$/, "");
  return `${text}%`;
}

export function formatApyInput(bps: number | null): string {
  if (bps == null) return "";
  const whole = Math.floor(bps / 100);
  const fraction = bps % 100;
  if (fraction === 0) return String(whole);
  return `${whole}.${String(fraction).padStart(2, "0")}`.replace(/0$/, "");
}

export function formatAmountInput(cents: number | null): string {
  if (cents == null) return "";
  const dollars = Math.trunc(cents / 100);
  const fraction = Math.abs(cents % 100);
  if (fraction === 0) return String(dollars);
  return `${dollars}.${String(fraction).padStart(2, "0")}`;
}

export function formatInterestRate(milliBps: number | null): string | null {
  if (milliBps == null) return null;
  const text = (milliBps / 1000).toFixed(3).replace(/\.0+$/, "").replace(/(\..*?)0+$/, "$1");
  return `${text}%`;
}

export function formatInterestInput(milliBps: number | null): string {
  const rate = formatInterestRate(milliBps);
  return rate ? rate.replace(/%$/, "") : "";
}
