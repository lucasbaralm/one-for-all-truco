import { NextRequest, NextResponse } from "next/server";

const GATE_COOKIE = "fodinha_gate";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Lets the gate screen itself, the route that validates the password, and static assets through.
  if (
    pathname.startsWith("/gate") ||
    pathname.startsWith("/api/gate") ||
    pathname.startsWith("/themes") ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  const hasAccess = request.cookies.get(GATE_COOKIE)?.value === "1";
  if (!hasAccess) {
    const url = request.nextUrl.clone();
    url.pathname = "/gate";
    url.search = "";
    url.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // Runs on everything except Next's internal assets (generated JS/CSS/images): those
  // are already filtered by the matcher itself, no need to check inside the function.
  matcher: ["/((?!_next/static|_next/image).*)"],
};
