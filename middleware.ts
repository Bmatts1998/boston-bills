import { NextResponse, type NextRequest } from "next/server";
import { isBlockedSignupPath } from "@/lib/http";

export function middleware(request: NextRequest) {
  if (isBlockedSignupPath(request.nextUrl.pathname)) {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex" },
    });
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/signup",
    "/sign-up",
    "/register",
    "/join",
    "/create-account",
    "/api/signup",
    "/api/register",
    "/api/users",
    "/invite",
  ],
};
