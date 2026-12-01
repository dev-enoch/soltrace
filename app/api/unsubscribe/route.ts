import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

async function processUnsubscribe(token: string) {
  const trimmed = token.trim();
  if (!trimmed) {
    return { status: 400, ok: false, error: "Unsubscribe token is required." };
  }

  const user = await prisma.user.findFirst({
    where: { unsubscribeToken: trimmed },
    select: { id: true, email: true, unsubscribed: true },
  });

  if (!user) {
    return { status: 404, ok: false, error: "Invalid or expired unsubscribe token." };
  }

  if (!user.unsubscribed) {
    await prisma.user.update({
      where: { id: user.id },
      data: { unsubscribed: true },
    });
  }

  return { status: 200, ok: true, email: user.email };
}

/**
 * 1-Click Unsubscribe via GET link inside alert/digest emails.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token") || "";
  const wantsJson =
    searchParams.get("format") === "json" ||
    (request.headers.get("accept") || "").includes("application/json");

  const result = await processUnsubscribe(token);

  if (wantsJson) {
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ success: true, unsubscribed: true });
  }

  if (!result.ok) {
    const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe Failed - Soltrace</title></head>
<body style="margin:0;padding:48px 16px;background:#0d0714;color:#f3e8ff;font-family:Arial,sans-serif;text-align:center;">
  <div style="max-width:440px;margin:0 auto;background:#190a28;border:1px solid #3b1458;border-radius:16px;padding:32px;">
    <h1 style="margin:0 0 12px 0;font-size:20px;color:#f87171;">Unable to Unsubscribe</h1>
    <p style="margin:0;font-size:14px;color:#d8b4fe;">${result.error}</p>
  </div>
</body>
</html>`;
    return new NextResponse(html, {
      status: result.status,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribed - Soltrace</title></head>
<body style="margin:0;padding:48px 16px;background:#0d0714;color:#f3e8ff;font-family:Arial,sans-serif;text-align:center;">
  <div style="max-width:440px;margin:0 auto;background:#190a28;border:1px solid #3b1458;border-radius:16px;padding:32px;">
    <div style="font-size:16px;font-weight:bold;color:#c084fc;margin-bottom:8px;">SOLTRACE</div>
    <h1 style="margin:0 0 12px 0;font-size:22px;color:#ffffff;">You Are Unsubscribed</h1>
    <p style="margin:0 0 24px 0;font-size:14px;line-height:1.5;color:#d8b4fe;">
      All alert emails and weekly portfolio digests have been disabled immediately.
    </p>
    <a href="/" style="display:inline-block;background:#9333ea;color:#ffffff;padding:10px 22px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:bold;">Return to Soltrace</a>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

/**
 * 1-Click Unsubscribe via POST (RFC 8058 List-Unsubscribe-Post or API client).
 */
export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  let token = searchParams.get("token") || "";

  if (!token) {
    const body = await request.json().catch(() => null);
    if (body && typeof body.token === "string") {
      token = body.token;
    }
  }

  const result = await processUnsubscribe(token);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ success: true, unsubscribed: true });
}
