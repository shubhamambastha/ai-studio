import { NextResponse, type NextRequest } from "next/server";

// Sends visitors without a session cookie to the login page, and back to where they were after signing in.
// This only checks that the cookie exists. The API decides if it is valid, and a 401 from it sends the
// visitor to login too (see lib/api.ts), so an expired or forged cookie is not trusted for long.
export function proxy(request: NextRequest) {
  if (request.cookies.has("session")) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  // Not the sign-in and sign-out pages, the API pass-through, or Next's own files.
  matcher: ["/((?!login|logout|api/|_next/static|_next/image|favicon.ico).*)"],
};
