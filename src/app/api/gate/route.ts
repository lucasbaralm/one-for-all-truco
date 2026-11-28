import { NextRequest, NextResponse } from "next/server";
import { GATE_COOKIE, gateSecret, gateToken, sameString } from "@/lib/gate";

const THIRTY_DAYS = 60 * 60 * 24 * 30;

export async function POST(request: NextRequest) {
  let password: string | undefined;
  try {
    const body = await request.json();
    password = body?.password;
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }

  const expected = process.env.SITE_GATE_PASSWORD;
  if (!expected) {
    return NextResponse.json({ error: "Portão não configurado no servidor." }, { status: 500 });
  }

  if (typeof password !== "string" || !sameString(password, expected)) {
    return NextResponse.json({ error: "Senha incorreta." }, { status: 401 });
  }

  // The cookie is signed (src/lib/gate.ts): a hand-made "fodinha_gate=1" doesn't open the gate.
  const response = NextResponse.json({ ok: true });
  response.cookies.set(GATE_COOKIE, await gateToken(gateSecret() ?? expected), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: THIRTY_DAYS,
  });
  return response;
}
