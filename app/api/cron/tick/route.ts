import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { runWatchlistSchedulerCycle } from "@/lib/alerts/scheduler";
import { isMondayDigestWindow, runWeeklyDigestCycle } from "@/lib/alerts/digest";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const maxDuration = 60;

function isAuthorizedCronRequest(request: NextRequest): { ok: boolean; status: number; error?: string } {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return { ok: false, status: 503, error: "CRON_SECRET is not configured on server." };
  }

  const authHeader = request.headers.get("authorization") || "";
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const headerToken = request.headers.get("x-cron-secret")?.trim() || "";
  const provided = bearerToken || headerToken;

  if (!provided) {
    return { ok: false, status: 401, error: "Missing cron authorization token." };
  }

  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "Invalid cron authorization token." };
  }

  return { ok: true, status: 200 };
}

/**
 * Serverless scheduler endpoint for $0/month managed hosting (Vercel Hobby + free cron).
 * Triggers watchlist cadence refreshes, alert evaluation, and Monday weekly digests.
 */
async function handleCronTick(request: NextRequest) {
  const auth = isAuthorizedCronRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const now = new Date();
  const { searchParams } = new URL(request.url);
  const forceDigest = searchParams.get("forceDigest") === "true";

  try {
    const scheduler = await runWatchlistSchedulerCycle({ now });
    let digest: Awaited<ReturnType<typeof runWeeklyDigestCycle>> | null = null;

    if (forceDigest || isMondayDigestWindow(now)) {
      digest = await runWeeklyDigestCycle(now);
    }

    return NextResponse.json({
      success: true,
      timestamp: now.toISOString(),
      scheduler,
      digest,
    });
  } catch (err: unknown) {
    logger.error("[cron:tick] Execution error:", err);
    const message = err instanceof Error ? err.message : "Cron tick execution failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handleCronTick(request);
}

export async function POST(request: NextRequest) {
  return handleCronTick(request);
}
