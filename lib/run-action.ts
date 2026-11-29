import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AppError, NotFoundError, type ActionState } from "./errors";
import { assertSameOrigin } from "./http";

export function rethrowNext(error: unknown): void {
  if (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string"
  ) {
    const digest = (error as { digest: string }).digest;
    if (
      digest.startsWith("NEXT_REDIRECT") ||
      digest.startsWith("NEXT_HTTP_ERROR_FALLBACK")
    ) {
      throw error;
    }
  }
}

export async function runAction(
  fn: () => Promise<ActionState | void>,
  fallback = "Couldn’t save that. Try again.",
): Promise<ActionState> {
  try {
    assertSameOrigin(await headers());
    return (await fn()) ?? {};
  } catch (error) {
    rethrowNext(error);
    if (error instanceof NotFoundError) notFound();
    if (error instanceof AppError) return { error: error.message };
    console.error(error);
    return { error: fallback };
  }
}
