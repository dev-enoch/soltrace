import { Resend } from "resend";
import { prisma } from "@/lib/prisma";
import { getRedis } from "@/lib/redis";
import { logger } from "@/lib/logger";

const resendApiKey = process.env.RESEND_API_KEY;
const resend = resendApiKey ? new Resend(resendApiKey) : null;
const fromEmail =
  process.env.ALERT_FROM_EMAIL ||
  process.env.RESEND_FROM_EMAIL ||
  "Soltrace Digest <digest@soltrace.io>";
const appUrl =
  process.env.APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://soltrace.io");

export interface DigestMoneyMove {
  walletAddress: string;
  label?: string | null;
  asset: string;
  valueDeltaUsd: number;
  currentValueUsd: number;
  summary: string;
}

export interface WeeklyDigestData {
  userId: string;
  email: string;
  unsubscribeToken: string;
  generatedAt: Date;
  walletCount: number;
  avgScoreNow: number | null;
  avgScoreLastWeek: number | null;
  scoreDelta: number | null;
  cohortAvgScore: number | null;
  topMoves: DigestMoneyMove[];
  recommendation: string;
}

/**
 * Strips HTML tags and counts visible words in an HTML email string.
 */
export function countVisibleWords(html: string): number {
  const withoutStyleAndHead = html
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const text = withoutStyleAndHead
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-zA-Z0-9#]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return 0;
  return text.split(" ").length;
}

/**
 * Computes global cohort average score across the most recent scored snapshots.
 */
export async function computeCohortAverageScore(): Promise<number | null> {
  const scores = await prisma.score.findMany({
    orderBy: { computedAt: "desc" },
    take: 200,
    select: { total: true },
  });

  if (!scores.length) return null;
  const sum = scores.reduce((acc, s) => acc + s.total, 0);
  return Math.round(sum / scores.length);
}

/**
 * Selects 1 concise, actionable recommendation based on portfolio factor averages.
 */
export function selectActionableRecommendation(params: {
  avgScoreNow: number | null;
  scoreDelta: number | null;
  cohortAvgScore: number | null;
  weakestFactor: string | null;
}): string {
  const { avgScoreNow, scoreDelta, cohortAvgScore, weakestFactor } = params;

  if (scoreDelta !== null && scoreDelta <= -8) {
    return "Your portfolio score dropped significantly this week; review new token exposure and verify exit liquidity.";
  }

  switch (weakestFactor) {
    case "concentration":
      return "Top position concentration is elevated; consider rebalancing gains into SOL or USDC to reduce single-asset risk.";
    case "liquidity":
      return "Exit depth on smaller holdings is thin; trim illiquid tail positions during favorable market volume.";
    case "composition":
      return "Increase core stablecoin or blue-chip SOL allocation to strengthen overall portfolio composition stability.";
    case "quality":
      return "Multiple unverified or dust tokens detected; revoke unused approvals and avoid interacting with unknown airdrops.";
    case "stability":
      return "Recent asset turnover raised volatility exposure; set a tighter VALUE_MOVE alert threshold on core wallets.";
    default:
      if (
        avgScoreNow !== null &&
        cohortAvgScore !== null &&
        avgScoreNow >= cohortAvgScore
      ) {
        return "Your watchlist outscores the Soltrace cohort average; keep alert thresholds active to lock in risk discipline.";
      }
      return "Review your top holdings weekly and keep concentration below 60% for resilient risk-adjusted performance.";
  }
}

/**
 * Computes weekly digest metrics for a single user across their watched wallets.
 */
export async function generateWeeklyDigestData(
  userId: string,
  now: Date = new Date()
): Promise<WeeklyDigestData | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      watchedWallets: {
        include: {
          wallet: true,
        },
      },
    },
  });

  if (!user || !user.email || user.unsubscribed || !user.watchedWallets.length) {
    return null;
  }

  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const scoreNows: number[] = [];
  const scoreThens: number[] = [];
  const factorTotals = {
    concentration: [] as number[],
    liquidity: [] as number[],
    composition: [] as number[],
    quality: [] as number[],
    stability: [] as number[],
  };
  const candidateMoves: DigestMoneyMove[] = [];

  for (const watched of user.watchedWallets) {
    const latestSnap = await prisma.snapshot.findFirst({
      where: { walletId: watched.walletId },
      orderBy: { takenAt: "desc" },
      include: { score: true, holdings: true },
    });

    if (!latestSnap) continue;

    // Closest snapshot at or before ~7 days ago, or earliest snapshot before latest
    let weekAgoSnap = await prisma.snapshot.findFirst({
      where: {
        walletId: watched.walletId,
        takenAt: { lte: sevenDaysAgo },
      },
      orderBy: { takenAt: "desc" },
      include: { score: true, holdings: true },
    });

    if (!weekAgoSnap) {
      weekAgoSnap = await prisma.snapshot.findFirst({
        where: {
          walletId: watched.walletId,
          id: { not: latestSnap.id },
        },
        orderBy: { takenAt: "asc" },
        include: { score: true, holdings: true },
      });
    }

    if (latestSnap.score) {
      scoreNows.push(latestSnap.score.total);
      factorTotals.concentration.push(latestSnap.score.concentration);
      factorTotals.liquidity.push(latestSnap.score.liquidity);
      factorTotals.composition.push(latestSnap.score.composition);
      factorTotals.quality.push(latestSnap.score.quality);
      factorTotals.stability.push(latestSnap.score.stability);
    }

    if (weekAgoSnap?.score) {
      scoreThens.push(weekAgoSnap.score.total);
    }

    // Compute per-asset value moves between weekAgoSnap and latestSnap
    const prevValByMint = new Map<string, number>();
    if (weekAgoSnap) {
      for (const h of weekAgoSnap.holdings) {
        prevValByMint.set(h.mint, Number(h.valueUsd ?? 0));
      }
    }

    for (const h of latestSnap.holdings) {
      if (h.isDust) continue;
      const currVal = Number(h.valueUsd ?? 0);
      const prevVal = prevValByMint.get(h.mint) ?? 0;
      const delta = weekAgoSnap ? currVal - prevVal : currVal;
      const asset = h.symbol || h.mint.slice(0, 6);

      if (Math.abs(delta) >= 1 || (!weekAgoSnap && currVal >= 1)) {
        const sign = delta >= 0 ? "+" : "-";
        const absStr = Math.abs(Math.round(delta)).toLocaleString("en-US");
        candidateMoves.push({
          walletAddress: watched.wallet.address,
          label: watched.label,
          asset,
          valueDeltaUsd: delta,
          currentValueUsd: currVal,
          summary: weekAgoSnap
            ? `${asset} ${sign}$${absStr}`
            : `${asset} $${Math.round(currVal).toLocaleString("en-US")}`,
        });
      }
    }
  }

  const avgScoreNow = scoreNows.length
    ? Math.round(scoreNows.reduce((a, b) => a + b, 0) / scoreNows.length)
    : null;
  const avgScoreLastWeek = scoreThens.length
    ? Math.round(scoreThens.reduce((a, b) => a + b, 0) / scoreThens.length)
    : null;
  const scoreDelta =
    avgScoreNow !== null && avgScoreLastWeek !== null
      ? avgScoreNow - avgScoreLastWeek
      : null;

  // Determine weakest factor across watched wallets
  let weakestFactor: string | null = null;
  let lowestFactorAvg = 101;
  for (const [key, vals] of Object.entries(factorTotals)) {
    if (vals.length) {
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      if (avg < lowestFactorAvg) {
        lowestFactorAvg = avg;
        weakestFactor = key;
      }
    }
  }

  const cohortAvgScore = await computeCohortAverageScore();
  const topMoves = candidateMoves
    .sort((a, b) => Math.abs(b.valueDeltaUsd) - Math.abs(a.valueDeltaUsd))
    .slice(0, 3);

  const recommendation = selectActionableRecommendation({
    avgScoreNow,
    scoreDelta,
    cohortAvgScore,
    weakestFactor: lowestFactorAvg < 65 ? weakestFactor : null,
  });

  return {
    userId: user.id,
    email: user.email,
    unsubscribeToken: user.unsubscribeToken,
    generatedAt: now,
    walletCount: user.watchedWallets.length,
    avgScoreNow,
    avgScoreLastWeek,
    scoreDelta,
    cohortAvgScore,
    topMoves,
    recommendation,
  };
}

/**
 * Builds concise Monday weekly digest HTML (<40KB and <200 visible words).
 */
export function buildWeeklyDigestHtml(data: WeeklyDigestData): string {
  const unsubUrl = `${appUrl}/api/unsubscribe?token=${encodeURIComponent(
    data.unsubscribeToken
  )}`;

  const scoreStr = data.avgScoreNow !== null ? `${data.avgScoreNow}/100` : "N/A";
  const deltaStr =
    data.scoreDelta !== null
      ? `${data.scoreDelta >= 0 ? "+" : ""}${data.scoreDelta} vs last wk`
      : "First week baseline";
  const cohortStr =
    data.cohortAvgScore !== null ? `${data.cohortAvgScore}/100` : "N/A";

  const movesHtml = data.topMoves.length
    ? data.topMoves
        .map(
          (m) =>
            `<li style="margin:0 0 6px 0;color:#e9d5ff;"><strong>${m.summary}</strong> (${m.walletAddress.slice(0, 4)}...${m.walletAddress.slice(-4)})</li>`
        )
        .join("")
    : `<li style="margin:0;color:#c084fc;">No major balance shifts recorded this week.</li>`;

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Soltrace Weekly Digest</title></head>
<body style="margin:0;padding:24px 12px;background:#0d0714;font-family:Arial,sans-serif;color:#f3e8ff;">
  <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#190a28;border:1px solid #3b1458;border-radius:14px;">
    <tr>
      <td style="padding:20px 24px;border-bottom:1px solid #3b1458;">
        <strong style="font-size:18px;color:#c084fc;">SOLTRACE WEEKLY</strong>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 24px;">
        <p style="margin:0 0 12px 0;font-size:14px;color:#d8b4fe;">
          Weekly summary across <strong>${data.walletCount}</strong> watched wallet(s):
        </p>
        <p style="margin:0 0 16px 0;font-size:15px;color:#ffffff;">
          <strong>Score Now:</strong> ${scoreStr} (${deltaStr}) &bull; <strong>Cohort Avg:</strong> ${cohortStr}
        </p>
        <div style="font-size:12px;font-weight:bold;color:#a855f7;text-transform:uppercase;margin-bottom:6px;">Top Money Moves</div>
        <ul style="margin:0 0 16px 0;padding-left:18px;font-size:13px;">${movesHtml}</ul>
        <div style="font-size:12px;font-weight:bold;color:#a855f7;text-transform:uppercase;margin-bottom:4px;">Actionable Tip</div>
        <p style="margin:0 0 20px 0;font-size:13px;color:#e9d5ff;">${data.recommendation}</p>
        <a href="${appUrl}" style="display:inline-block;background:#9333ea;color:#ffffff;padding:10px 20px;border-radius:8px;text-decoration:none;font-size:13px;font-weight:bold;">Open Dashboard</a>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;border-top:1px solid #3b1458;font-size:11px;color:#a855f7;text-align:center;">
        <a href="${unsubUrl}" style="color:#c084fc;text-decoration:underline;">1-Click Unsubscribe</a>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Dispatches weekly digest email to a user.
 */
export async function sendWeeklyDigest(
  data: WeeklyDigestData
): Promise<{ success: boolean; messageId: string }> {
  const html = buildWeeklyDigestHtml(data);

  if (!resend) {
    logger.info(
      `[digest:mock] Simulated weekly digest sent to ${data.email} (score: ${data.avgScoreNow ?? "N/A"})`
    );
    return { success: true, messageId: `mock_digest_${Date.now()}` };
  }

  const { data: resp, error } = await resend.emails.send({
    from: fromEmail,
    to: data.email,
    subject: `Soltrace Weekly Portfolio Digest (${data.avgScoreNow !== null ? `Score ${data.avgScoreNow}/100` : "Summary"})`,
    html,
  });

  if (error || !resp) {
    throw new Error(error?.message || "Failed to send weekly digest email.");
  }

  return { success: true, messageId: resp.id };
}

/**
 * Computes ISO week key (e.g., 2026-W49) for deduplicating Monday dispatches.
 */
export function getIsoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/**
 * Checks if current UTC timestamp is Monday 08:00 window (08:00-08:59 UTC).
 */
export function isMondayDigestWindow(now: Date = new Date()): boolean {
  return now.getUTCDay() === 1 && now.getUTCHours() === 8;
}

/**
 * Runs weekly digest batch across all eligible users.
 */
export async function runWeeklyDigestCycle(
  now: Date = new Date()
): Promise<{ processed: number; sent: number; skipped: number; errors: number }> {
  const users = await prisma.user.findMany({
    where: {
      unsubscribed: false,
      email: { not: null },
      watchedWallets: { some: {} },
    },
    select: { id: true },
  });

  const redis = getRedis();
  const weekKey = getIsoWeekKey(now);

  let processed = 0;
  let sent = 0;
  let skipped = 0;
  let errors = 0;

  for (const u of users) {
    processed++;
    const dedupeRedisKey = `digest:sent:${u.id}:${weekKey}`;

    if (redis) {
      try {
        const alreadySent = await redis.get(dedupeRedisKey);
        if (alreadySent) {
          skipped++;
          continue;
        }
      } catch {
        // Proceed if Redis lookup fails
      }
    }

    try {
      const digest = await generateWeeklyDigestData(u.id, now);
      if (!digest) {
        skipped++;
        continue;
      }

      await sendWeeklyDigest(digest);
      sent++;

      if (redis) {
        await redis.set(dedupeRedisKey, "1", { ex: 7 * 24 * 60 * 60 }).catch(() => {});
      }
    } catch (err) {
      logger.error(`[digest] Failed weekly digest for user ${u.id}:`, err);
      errors++;
    }
  }

  return { processed, sent, skipped, errors };
}
