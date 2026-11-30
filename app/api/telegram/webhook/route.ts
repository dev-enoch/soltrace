import { NextRequest, NextResponse } from "next/server";
import { handleTelegramWebhook } from "@/lib/alerts/transports/telegram";

export async function POST(request: NextRequest) {
  try {
    const update = await request.json().catch(() => null);
    if (!update || typeof update !== "object") {
      return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
    }

    const result = await handleTelegramWebhook(update);
    return NextResponse.json({ ok: true, result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Webhook processing error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
