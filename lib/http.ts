import { AppError } from "./errors";

const BLOCKED = new Set([
  "/signup",
  "/sign-up",
  "/register",
  "/join",
  "/create-account",
  "/api/signup",
  "/api/register",
  "/api/users",
]);

export function isBlockedSignupPath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (BLOCKED.has(path)) return true;
  return path === "/invite";
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim() ?? "";
    if (/^[a-fA-F0-9:.]+$/.test(first)) return first.slice(0, 64);
  }
  const real = headers.get("x-real-ip")?.trim() ?? "";
  if (/^[a-fA-F0-9:.]+$/.test(real)) return real.slice(0, 64);
  return "unknown";
}

export function assertSameOrigin(headers: Headers): void {
  const origin = headers.get("origin");
  const hostHeader = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "")
    .split(",")[0]
    .trim();
  const proto = (headers.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  if (!origin || !hostHeader || (proto !== "http" && proto !== "https")) {
    throw new AppError("Couldn’t save that. Refresh the page and try again.");
  }
  if (!/^[a-zA-Z0-9.\-:]+$/.test(hostHeader)) {
    throw new AppError("Couldn’t save that. Refresh the page and try again.");
  }
  if (origin !== `${proto}://${hostHeader}`) {
    console.error("Blocked a cross-origin form submission.");
    throw new AppError("Couldn’t save that. Refresh the page and try again.");
  }
}

export function publicOrigin(headers: Headers): string {
  const configured = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL;
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // Fall through to the request host.
    }
  }
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost")
    .split(",")[0]
    .trim();
  const proto = (headers.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  return `${proto}://${host}`;
}
