/**
 * Seam for a future read-only MaddMarsh sync.
 *
 * Do not call the MaddMarsh API from this app until Boston has a read-only key
 * and explicitly asks to connect it. This module is the only place that work
 * should hook into.
 */
export type RemoteBusinessUnit = {
  externalId: string;
  name: string;
  unitType: string;
  purchaseCents: number;
  expenseCents: number;
  expectedSaleCents: number | null;
  shareBps: number;
  status: "in_stock" | "sold";
};

export async function pullRemoteBusinessUnits(): Promise<
  { ok: true; units: RemoteBusinessUnit[] } | { ok: false; reason: "not-configured" }
> {
  return { ok: false, reason: "not-configured" };
}
