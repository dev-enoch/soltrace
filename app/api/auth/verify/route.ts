import { NextResponse } from "next/server";
import {
  verifyMagicLinkToken,
  createSession,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token")?.trim();
  const wantsJson =
    searchParams.get("json") === "true" ||
    request.headers.get("accept")?.includes("application/json");

  const baseUrl = new URL(request.url).origin;

  if (!token) {
    if (wantsJson) {
      return NextResponse.json({ error: "Missing token" }, { status: 400 });
    }
    return NextResponse.redirect(`${baseUrl}/?auth_error=missing_token`);
  }

  const result = await verifyMagicLinkToken(token);

  if (!result) {
    if (wantsJson) {
      return NextResponse.json(
        { error: "Invalid or expired sign-in link" },
        { status: 401 }
      );
    }
    return NextResponse.redirect(`${baseUrl}/?auth_error=invalid_or_expired`);
  }

  const session = await createSession(result.user.id);

  const response = wantsJson
    ? NextResponse.json({
        success: true,
        user: {
          id: result.user.id,
          email: result.user.email,
          plan: result.user.plan,
        },
      })
    : NextResponse.redirect(`${baseUrl}/?auth=success`);

  // Set 30-day httpOnly session cookie
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: session.token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    expires: session.expiresAt,
  });

  return response;
}
