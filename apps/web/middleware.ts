import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const sessionCookieName = "xenteck_shield_session";
const protectedPagePrefixes = ["/dashboard", "/leads", "/settings", "/staff/dashboard"];
const protectedPageExactPaths = new Set(["/upload"]);
const protectedApiPrefixes = ["/api/internal"];

function hasProtectedPrefix(pathname: string, prefixes: string[]) {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const sessionCookie = request.cookies.get(sessionCookieName)?.value;
  const requiresPageSession =
    protectedPageExactPaths.has(pathname) || hasProtectedPrefix(pathname, protectedPagePrefixes);

  if (!sessionCookie && requiresPageSession) {
    const loginUrl = new URL("/staff", request.url);
    const redirectTarget = `${pathname}${request.nextUrl.search}`;
    if (redirectTarget !== "/staff") {
      loginUrl.searchParams.set("redirectTo", redirectTarget);
    }

    return NextResponse.redirect(loginUrl);
  }

  if (!sessionCookie && hasProtectedPrefix(pathname, protectedApiPrefixes)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const response = NextResponse.next();
  response.headers.set("x-request-id", crypto.randomUUID());
  response.headers.set("x-content-type-options", "nosniff");
  response.headers.set("x-frame-options", "DENY");
  response.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  if (process.env.NODE_ENV === "production") {
    response.headers.set(
      "content-security-policy",
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self';"
    );
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
