import { ensureOwnerFromEnv } from "./auth";
import { applySchema } from "./db";

let ready: Promise<void> | null = null;

export function prepareDatabase(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await applySchema();
      await ensureOwnerFromEnv();
    })().catch((error: unknown) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}
