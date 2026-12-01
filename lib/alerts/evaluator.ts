import { createHash } from "crypto";

export type RuleKind =
  | "SCORE_DROP"
  | "CONCENTRATION"
  | "NEW_LARGE_TOKEN"
  | "VALUE_MOVE"
  | "LIQUIDITY"
  | "DUST_GROWTH";

export type Channel = "EMAIL" | "TELEGRAM";
export type AlertSeverity = "info" | "warning" | "critical";

export interface AlertRuleInput {
  id: string;
  userId: string;
  walletId: string;
  kind: RuleKind;
  threshold: number;
  channel: Channel;
  active: boolean;
  cooldownHours?: number;
  lastFired?: Date | string | null;
  lastBaseline?: number | null;
}

export interface HoldingSnapshot {
  mint: string;
  symbol?: string | null;
  name?: string | null;
  amount: number;
  priceUsd?: number | null;
  valueUsd?: number | null;
  isDust?: boolean;
  liquidityUsd?: number | null;
  pct?: number;
}

export interface WalletSnapshotInput {
  id?: string;
  walletAddress?: string;
  address?: string;
  takenAt?: Date | string;
  totalUsd?: number;
  totalValueUsd?: number;
  totalScore?: number;
  score?: {
    total: number;
    band?: string;
    concentration?: number;
    liquidity?: number;
    composition?: number;
    quality?: number;
    stability?: number;
  } | null;
  scores?: {
    concentration?: number;
    liquidity?: number;
    composition?: number;
    quality?: number;
    stability?: number;
  };
  holdings: HoldingSnapshot[];
}

// Backward-compatibility alias
export type EvaluatorSnapshot = WalletSnapshotInput;
export type SnapshotHolding = HoldingSnapshot;

export interface UserAlertContext {
  quietHoursStart?: number | null; // e.g. 22
  quietHoursEnd?: number | null;   // e.g. 7
  unsubscribed?: boolean;
}

export interface TriggeredAlert {
  ruleId: string;
  userId?: string;
  walletId?: string;
  walletAddress: string;
  ruleKind: RuleKind;
  kind: RuleKind; // Alias for ruleKind
  channel: Channel;
  title: string;
  message: string;
  factor: string;
  severity: AlertSeverity;
  dedupeKey: string;
  inQuietHours: boolean;
  suppressedQuietHours: boolean; // Alias for inQuietHours (when non-critical)
  newBaseline?: number;
  metadata: {
    walletAddress: string;
    currentValue: number;
    threshold: number;
    baselineValue?: number | null;
    delta?: number;
    [key: string]: unknown;
  };
}

export interface EvaluateAlertRulesParams {
  rules: AlertRuleInput[];
  currSnapshot: WalletSnapshotInput;
  prevSnapshot?: WalletSnapshotInput | null;
  now?: Date;
  userContext?: UserAlertContext;
  userPreferences?: UserAlertContext; // Alias for userContext
}

export interface AlertEvaluationResult extends Array<TriggeredAlert> {
  triggeredAlerts: TriggeredAlert[];
  evaluatedRuleCount: number;
}

/**
 * Computes deterministic deduplication key for an alert event.
 * Format: sha256(ruleId:factor:YYYY-MM-DD)
 */
export function generateDedupeKey(
  ruleId: string,
  factor: string,
  date: Date
): string {
  const dayBucket = date.toISOString().split("T")[0];
  return createHash("sha256")
    .update(`${ruleId}:${factor}:${dayBucket}`)
    .digest("hex");
}

/**
 * Checks whether given date/time falls within quiet hours.
 * Handles wrap-around midnight (e.g. 22:00 to 07:00).
 */
export function isWithinQuietHours(
  date: Date,
  start: number = 22,
  end: number = 7
): boolean {
  if (start === end) return false;
  const hour = date.getUTCHours();
  if (start > end) {
    // Overnight window (e.g. 22 -> 7)
    return hour >= start || hour < end;
  }
  return hour >= start && hour < end;
}

export const isInQuietHours = isWithinQuietHours;

/**
 * Pure alert rule evaluator. Compares consecutive snapshots against rules
 * with hysteresis, cooldown, and quiet-hours tagging.
 */
export function evaluateAlertRules(
  params: EvaluateAlertRulesParams
): AlertEvaluationResult {
  const {
    rules,
    currSnapshot,
    prevSnapshot,
    now = new Date(),
  } = params;

  const userContext = params.userContext || params.userPreferences;

  if (userContext?.unsubscribed) {
    const emptyResult = Object.assign([] as TriggeredAlert[], {
      triggeredAlerts: [] as TriggeredAlert[],
      evaluatedRuleCount: rules.length,
    });
    return emptyResult;
  }

  const quietStart = userContext?.quietHoursStart ?? 22;
  const quietEnd = userContext?.quietHoursEnd ?? 7;
  const inQuietHours = isWithinQuietHours(now, quietStart, quietEnd);

  const rawAddr = currSnapshot.walletAddress || currSnapshot.address || "";
  const walletShort =
    rawAddr.length >= 8
      ? `${rawAddr.slice(0, 4)}...${rawAddr.slice(-4)}`
      : rawAddr || "wallet";

  const triggeredAlerts: TriggeredAlert[] = [];

  for (const rule of rules) {
    if (!rule.active) continue;

    // Check Cooldown window
    if (rule.lastFired) {
      const lastFiredTime = new Date(rule.lastFired).getTime();
      const cooldownHours = rule.cooldownHours ?? 24;
      const elapsedHours = (now.getTime() - lastFiredTime) / (1000 * 60 * 60);
      if (elapsedHours < cooldownHours) {
        continue; // Under cooldown, skip evaluation
      }
    }

    switch (rule.kind) {
      case "SCORE_DROP": {
        const currScore = currSnapshot.score?.total ?? currSnapshot.totalScore ?? null;
        if (currScore === null) break;

        const prevScore = prevSnapshot?.score?.total ?? prevSnapshot?.totalScore ?? null;

        // Baseline priority: lastBaseline on rule -> prevSnapshot score -> null
        const baseline = rule.lastBaseline ?? prevScore ?? null;
        if (baseline === null) break;

        const delta = currScore - baseline;

        // Hysteresis check:
        // If lastBaseline exists and delta <= -threshold, verify recovery margin if applicable
        if (delta <= -Math.abs(rule.threshold)) {
          if (rule.lastBaseline !== null && rule.lastBaseline !== undefined && prevScore !== null) {
            const recoveryMargin = 3;
            const hadRecovered = prevScore >= rule.lastBaseline + recoveryMargin;
            const furtherDrop = currScore <= rule.lastBaseline - Math.abs(rule.threshold);
            if (!hadRecovered && !furtherDrop) {
              // Within hysteresis deadband
              break;
            }
          }

          const dropMagnitude = Math.abs(delta);
          const severity: AlertSeverity =
            dropMagnitude >= 15 ? "critical" : "warning";
          const dedupeKey = generateDedupeKey(rule.id, "SCORE_DROP", now);
          const band = currSnapshot.score?.band || "Unknown";

          triggeredAlerts.push({
            ruleId: rule.id,
            userId: rule.userId,
            walletId: rule.walletId,
            walletAddress: rawAddr,
            ruleKind: "SCORE_DROP",
            kind: "SCORE_DROP",
            channel: rule.channel,
            title: `Soltrace Risk Score Dropped (-${dropMagnitude} pts)`,
            message: `Risk score for ${walletShort} declined from ${baseline} to ${currScore} (Band: ${band}).`,
            factor: "score_drop",
            severity,
            dedupeKey,
            inQuietHours,
            suppressedQuietHours: inQuietHours && severity !== "critical",
            newBaseline: currScore,
            metadata: {
              walletAddress: rawAddr,
              currentValue: currScore,
              threshold: rule.threshold,
              baselineValue: baseline,
              delta,
              band,
            },
          });
        }
        break;
      }

      case "CONCENTRATION": {
        const totalVal = currSnapshot.totalUsd ?? currSnapshot.totalValueUsd ?? 0;
        if (totalVal <= 0 || !currSnapshot.holdings.length) break;

        // Find top holding by valuation or pct
        let topHolding: HoldingSnapshot | null = null;
        let maxVal = -1;
        let maxPct = -1;

        for (const h of currSnapshot.holdings) {
          const val = h.valueUsd ?? 0;
          const pct = h.pct !== undefined ? h.pct : totalVal > 0 ? (val / totalVal) * 100 : 0;
          if (pct > maxPct) {
            maxPct = pct;
            maxVal = val;
            topHolding = h;
          }
        }

        if (!topHolding || maxPct <= 0) break;

        const topPct = maxPct;
        if (topPct >= rule.threshold) {
          if (rule.lastBaseline !== null && rule.lastBaseline !== undefined) {
            if (topPct < rule.lastBaseline + 5) {
              break;
            }
          }

          const assetName = topHolding.symbol || topHolding.mint.slice(0, 8);
          const severity: AlertSeverity = topPct >= 80 ? "critical" : "warning";
          const dedupeKey = generateDedupeKey(
            rule.id,
            `CONCENTRATION_${topHolding.mint.slice(0, 8)}`,
            now
          );

          triggeredAlerts.push({
            ruleId: rule.id,
            userId: rule.userId,
            walletId: rule.walletId,
            walletAddress: rawAddr,
            ruleKind: "CONCENTRATION",
            kind: "CONCENTRATION",
            channel: rule.channel,
            title: `High Portfolio Concentration (${topPct.toFixed(1)}%)`,
            message: `Top asset ${assetName} represents ${topPct.toFixed(1)}% of ${walletShort} (threshold: ${rule.threshold}%).`,
            factor: "concentration",
            severity,
            dedupeKey,
            inQuietHours,
            suppressedQuietHours: inQuietHours && severity !== "critical",
            newBaseline: Math.round(topPct),
            metadata: {
              walletAddress: rawAddr,
              currentValue: topPct,
              threshold: rule.threshold,
              topMint: topHolding.mint,
              topSymbol: topHolding.symbol,
              topValueUsd: maxVal,
            },
          });
        }
        break;
      }

      case "NEW_LARGE_TOKEN": {
        const totalVal = currSnapshot.totalUsd ?? currSnapshot.totalValueUsd ?? 0;
        if (totalVal <= 0) break;
        const prevMints = new Set(
          (prevSnapshot?.holdings || []).map((h) => h.mint)
        );

        for (const h of currSnapshot.holdings) {
          if (!prevMints.has(h.mint)) {
            const val = h.valueUsd ?? 0;
            const pct = h.pct !== undefined ? h.pct : totalVal > 0 ? (val / totalVal) * 100 : 0;
            if (pct >= rule.threshold) {
              const sym = h.symbol || h.mint.slice(0, 8);
              const dedupeKey = generateDedupeKey(
                rule.id,
                `NEW_TOKEN_${h.mint.slice(0, 8)}`,
                now
              );

              triggeredAlerts.push({
                ruleId: rule.id,
                userId: rule.userId,
                walletId: rule.walletId,
                walletAddress: rawAddr,
                ruleKind: "NEW_LARGE_TOKEN",
                kind: "NEW_LARGE_TOKEN",
                channel: rule.channel,
                title: `New Significant Position Added (${sym})`,
                message: `New asset ${sym} entered ${walletShort} valued at $${val.toLocaleString(undefined, { maximumFractionDigits: 2 })} (${pct.toFixed(1)}% of portfolio).`,
                factor: "new_large_token",
                severity: "warning",
                dedupeKey,
                inQuietHours,
                suppressedQuietHours: inQuietHours,
                newBaseline: Math.round(pct),
                metadata: {
                  walletAddress: rawAddr,
                  currentValue: pct,
                  threshold: rule.threshold,
                  mint: h.mint,
                  symbol: h.symbol,
                  valueUsd: val,
                },
              });
            }
          }
        }
        break;
      }

      case "VALUE_MOVE": {
        const currVal = currSnapshot.totalUsd ?? currSnapshot.totalValueUsd ?? 0;
        const prevVal = prevSnapshot?.totalUsd ?? prevSnapshot?.totalValueUsd ?? 0;

        const baseline =
          rule.lastBaseline ?? (prevVal > 0 ? prevVal : null);

        if (baseline === null || baseline <= 0 || currVal <= 0) break;

        const pctChange = ((currVal - baseline) / baseline) * 100;

        if (Math.abs(pctChange) >= rule.threshold) {
          const sign = pctChange > 0 ? "+" : "";
          const severity: AlertSeverity =
            pctChange <= -25 ? "critical" : pctChange < 0 ? "warning" : "info";
          const dedupeKey = generateDedupeKey(rule.id, "VALUE_MOVE", now);

          triggeredAlerts.push({
            ruleId: rule.id,
            userId: rule.userId,
            walletId: rule.walletId,
            walletAddress: rawAddr,
            ruleKind: "VALUE_MOVE",
            kind: "VALUE_MOVE",
            channel: rule.channel,
            title: `Portfolio Value Moved ${sign}${pctChange.toFixed(1)}%`,
            message: `Total portfolio value for ${walletShort} shifted from $${baseline.toLocaleString(undefined, { maximumFractionDigits: 0 })} to $${currVal.toLocaleString(undefined, { maximumFractionDigits: 0 })} (${sign}${pctChange.toFixed(1)}%).`,
            factor: "value_move",
            severity,
            dedupeKey,
            inQuietHours,
            suppressedQuietHours: inQuietHours && severity !== "critical",
            newBaseline: currVal,
            metadata: {
              walletAddress: rawAddr,
              currentValue: currVal,
              threshold: rule.threshold,
              baselineValue: baseline,
              pctChange,
            },
          });
        }
        break;
      }

      case "LIQUIDITY": {
        // Check 1: Liquidity factor score (if scores object present)
        const liqScore = currSnapshot.score?.liquidity ?? currSnapshot.scores?.liquidity;
        if (liqScore !== undefined && liqScore <= rule.threshold) {
          const dedupeKey = generateDedupeKey(rule.id, "LIQUIDITY_SCORE", now);
          triggeredAlerts.push({
            ruleId: rule.id,
            userId: rule.userId,
            walletId: rule.walletId,
            walletAddress: rawAddr,
            ruleKind: "LIQUIDITY",
            kind: "LIQUIDITY",
            channel: rule.channel,
            title: `Liquidity Warning: Score Dropped to ${liqScore}`,
            message: `Portfolio liquidity factor is at ${liqScore}/100, indicating severe exit slippage or low depth for top holdings.`,
            factor: "liquidity",
            severity: liqScore <= 20 ? "critical" : "warning",
            dedupeKey,
            inQuietHours,
            suppressedQuietHours: inQuietHours,
            newBaseline: liqScore,
            metadata: {
              walletAddress: rawAddr,
              currentValue: liqScore,
              threshold: rule.threshold,
            },
          });
          break;
        }

        // Check 2: Top-5 holdings liquidity-to-value ratio
        for (const h of currSnapshot.holdings.slice(0, 5)) {
          const val = h.valueUsd ?? 0;
          if (val > 100 && h.liquidityUsd !== undefined && h.liquidityUsd !== null) {
            const ratio = val > 0 ? h.liquidityUsd / val : 999;
            if (ratio < rule.threshold) {
              const sym = h.symbol || h.mint.slice(0, 8);
              const dedupeKey = generateDedupeKey(
                rule.id,
                `LIQUIDITY_${h.mint.slice(0, 8)}`,
                now
              );

              triggeredAlerts.push({
                ruleId: rule.id,
                userId: rule.userId,
                walletId: rule.walletId,
                walletAddress: rawAddr,
                ruleKind: "LIQUIDITY",
                kind: "LIQUIDITY",
                channel: rule.channel,
                title: `Low Liquidity Alert on ${sym} (${ratio.toFixed(2)}x)`,
                message: `DEX liquidity for ${sym} is only ${ratio.toFixed(2)}x your position size ($${Math.round(h.liquidityUsd).toLocaleString()} pool depth).`,
                factor: "liquidity",
                severity: ratio < 1.0 ? "critical" : "warning",
                dedupeKey,
                inQuietHours,
                suppressedQuietHours: inQuietHours && ratio >= 1.0,
                metadata: {
                  walletAddress: rawAddr,
                  currentValue: ratio,
                  threshold: rule.threshold,
                  mint: h.mint,
                  symbol: h.symbol,
                  positionValueUsd: val,
                  liquidityUsd: h.liquidityUsd,
                },
              });
              break;
            }
          }
        }
        break;
      }

      case "DUST_GROWTH": {
        const currDustCount = currSnapshot.holdings.filter((h) => h.isDust).length;
        const prevDustCount = prevSnapshot
          ? prevSnapshot.holdings.filter((h) => h.isDust).length
          : 0;

        const growth = currDustCount - prevDustCount;
        if (growth >= rule.threshold) {
          const dedupeKey = generateDedupeKey(rule.id, "DUST_GROWTH", now);
          triggeredAlerts.push({
            ruleId: rule.id,
            userId: rule.userId,
            walletId: rule.walletId,
            walletAddress: rawAddr,
            ruleKind: "DUST_GROWTH",
            kind: "DUST_GROWTH",
            channel: rule.channel,
            title: `Dust Token Growth (+${growth} tokens)`,
            message: `Detected an influx of ${growth} spam/dust tokens into ${walletShort} (Total dust: ${currDustCount}).`,
            factor: "dust_growth",
            severity: "info",
            dedupeKey,
            inQuietHours,
            suppressedQuietHours: inQuietHours,
            newBaseline: currDustCount,
            metadata: {
              walletAddress: rawAddr,
              currentValue: growth,
              threshold: rule.threshold,
              totalDust: currDustCount,
              priorDust: prevDustCount,
            },
          });
        }
        break;
      }
    }
  }

  const result = Object.assign([...triggeredAlerts], {
    triggeredAlerts,
    evaluatedRuleCount: rules.length,
  });

  return result;
}
