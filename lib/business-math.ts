export function ownerShareCents(amountCents: number, shareBps: number): number {
  if (!Number.isSafeInteger(amountCents) || !Number.isSafeInteger(shareBps)) {
    throw new Error("Amount is out of range.");
  }
  return Math.round((amountCents * shareBps) / 10_000);
}

export function autoProfitCents(saleCents: number, purchaseCents: number): number {
  if (!Number.isSafeInteger(saleCents) || !Number.isSafeInteger(purchaseCents)) {
    throw new Error("Amount is out of range.");
  }
  return saleCents - purchaseCents;
}

export function splitUnitName(name: string): { year: number | null; make: string; model: string } {
  const trimmed = name.trim().replace(/\s+/g, " ");
  const match = trimmed.match(/^(\d{4})\s+(.+)$/);
  const rest = match ? match[2] : trimmed;
  const year = match ? Number(match[1]) : null;
  const parts = rest.split(" ").filter(Boolean);
  if (parts.length === 0) return { year, make: trimmed, model: trimmed };
  if (parts.length === 1) return { year, make: parts[0], model: parts[0] };
  return { year, make: parts[0], model: parts.slice(1).join(" ") };
}
