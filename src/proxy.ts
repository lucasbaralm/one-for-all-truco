import { NextRequest, NextResponse } from "next/server";
import { GATE_COOKIE, gateSecret, isValidGateCookie } from "@/lib/gate";

// The password gate in front of the whole site (Next 16 `proxy`, formerly `middleware`). Without a valid gate
// cookie every page goes to /gate, remembering where to come back. The cookie is signed (src/lib/gate.ts): setting
// it by hand doesn't work any more.
export async function proxy(request: NextRequest) {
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

  const hasAccess = await isValidGateCookie(request.cookies.get(GATE_COOKIE)?.value, gateSecret());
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
