import { describe, it, expect } from "vitest";
import {
  evaluateAlertRules,
  generateDedupeKey,
  isInQuietHours,
  AlertRuleInput,
  WalletSnapshotInput,
} from "./evaluator";

describe("Alert Evaluator - Pure Engine", () => {
  const dummyWallet = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

  const prevSnapshot: WalletSnapshotInput = {
    walletAddress: dummyWallet,
    totalUsd: 10000,
    score: {
      total: 78,
      band: "Low Risk",
      concentration: 60,
      liquidity: 75,
      composition: 80,
      quality: 85,
      stability: 90,
    },
    holdings: [
      { mint: "So11111111111111111111111111111111111111112", symbol: "SOL", amount: 50, priceUsd: 150, valueUsd: 7500, pct: 75, isDust: false },
      { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", amount: 2500, priceUsd: 1, valueUsd: 2500, pct: 25, isDust: false },
    ],
  };

  const currSnapshot: WalletSnapshotInput = {
    walletAddress: dummyWallet,
    totalUsd: 7000, // Dropped by 30%
    score: {
      total: 68, // Dropped by 10 points
      band: "Moderate Risk",
      concentration: 50,
      liquidity: 35, // Dropped below 40
      composition: 70,
      quality: 75,
      stability: 80,
    },
    holdings: [
      { mint: "So11111111111111111111111111111111111111112", symbol: "SOL", amount: 20, priceUsd: 150, valueUsd: 3000, pct: 42.8, isDust: false },
      { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", amount: 2000, priceUsd: 1, valueUsd: 2000, pct: 28.6, isDust: false },
      { mint: "DeZ3Wr2NU1CXghxDMB4qqGLR4L87754MQK3xS3D14vrr", symbol: "BONK", amount: 1000000, priceUsd: 0.002, valueUsd: 2000, pct: 28.6, isDust: false },
    ],
  };

  it("generates deterministic deduplication keys", () => {
    const now = new Date("2026-11-30T14:00:00Z");
    const key1 = generateDedupeKey("rule-1", "score_drop", now);
    const key2 = generateDedupeKey("rule-1", "score_drop", now);
    const diffFactor = generateDedupeKey("rule-1", "liquidity_risk", now);
    const diffDay = generateDedupeKey("rule-1", "score_drop", new Date("2026-12-01T14:00:00Z"));

    expect(key1).toBe(key2);
    expect(key1).not.toBe(diffFactor);
    expect(key1).not.toBe(diffDay);
    expect(key1).toHaveLength(64);
  });

  it("accurately detects quiet hours spanning midnight", () => {
    // 22:00 to 07:00 UTC
    expect(isInQuietHours(new Date("2026-11-30T23:30:00Z"), 22, 7)).toBe(true);
    expect(isInQuietHours(new Date("2026-11-30T04:00:00Z"), 22, 7)).toBe(true);
    expect(isInQuietHours(new Date("2026-11-30T12:00:00Z"), 22, 7)).toBe(false);
    expect(isInQuietHours(new Date("2026-11-30T21:59:00Z"), 22, 7)).toBe(false);
  });

  it("evaluates SCORE_DROP rule accurately", () => {
    const rules: AlertRuleInput[] = [
      {
        id: "r-score-drop",
        userId: "user-1",
        walletId: "w-1",
        kind: "SCORE_DROP",
        threshold: 8,
        channel: "EMAIL",
        active: true,
      },
    ];

    const { triggeredAlerts, evaluatedRuleCount } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot,
      now: new Date("2026-11-30T14:00:00Z"),
    });

    expect(evaluatedRuleCount).toBe(1);
    expect(triggeredAlerts).toHaveLength(1);
    expect(triggeredAlerts[0].ruleKind).toBe("SCORE_DROP");
    expect(triggeredAlerts[0].severity).toBe("warning");
    expect(triggeredAlerts[0].title).toContain("Soltrace Risk Score Dropped (-10 pts)");
    expect(triggeredAlerts[0].newBaseline).toBe(68);
  });

  it("respects SCORE_DROP hysteresis to prevent alert spam", () => {
    const rules: AlertRuleInput[] = [
      {
        id: "r-score-drop",
        userId: "user-1",
        walletId: "w-1",
        kind: "SCORE_DROP",
        threshold: 8,
        channel: "EMAIL",
        active: true,
        lastBaseline: 69, // Previously fired at 69
      },
    ];

    // Score is 68. Relative to baseline 69, delta is -1 (not <= -8)
    const { triggeredAlerts: deadbandAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot: {
        ...currSnapshot,
        score: { total: 68, band: "Moderate Risk" },
      },
      now: new Date("2026-11-30T14:00:00Z"),
    });

    expect(deadbandAlerts).toHaveLength(0);

    // If score drops to 60 (delta is -9 relative to baseline 69)
    const { triggeredAlerts: furtherDropAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot: {
        ...currSnapshot,
        score: { total: 60, band: "High Risk" },
      },
      now: new Date("2026-11-30T14:00:00Z"),
    });

    expect(furtherDropAlerts).toHaveLength(1);
    expect(furtherDropAlerts[0].ruleKind).toBe("SCORE_DROP");
  });

  it("evaluates CONCENTRATION rule trigger", () => {
    const rules: AlertRuleInput[] = [
      {
        id: "r-concentration",
        userId: "user-1",
        walletId: "w-1",
        kind: "CONCENTRATION",
        threshold: 70,
        channel: "EMAIL",
        active: true,
      },
    ];

    // prevSnapshot top holding is SOL at 75% >= 70% threshold
    const { triggeredAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot: null,
      currSnapshot: prevSnapshot,
      now: new Date("2026-11-30T14:00:00Z"),
    });

    expect(triggeredAlerts).toHaveLength(1);
    expect(triggeredAlerts[0].ruleKind).toBe("CONCENTRATION");
    expect(triggeredAlerts[0].title).toContain("High Portfolio Concentration (75.0%)");
  });

  it("evaluates NEW_LARGE_TOKEN rule", () => {
    const rules: AlertRuleInput[] = [
      {
        id: "r-new-token",
        userId: "user-1",
        walletId: "w-1",
        kind: "NEW_LARGE_TOKEN",
        threshold: 15, // BONK is 28.6% and was not in prevSnapshot
        channel: "EMAIL",
        active: true,
      },
    ];

    const { triggeredAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot,
      now: new Date("2026-11-30T14:00:00Z"),
    });

    expect(triggeredAlerts).toHaveLength(1);
    expect(triggeredAlerts[0].ruleKind).toBe("NEW_LARGE_TOKEN");
    expect(triggeredAlerts[0].title).toContain("New Significant Position Added (BONK)");
  });

  it("evaluates VALUE_MOVE rule", () => {
    const rules: AlertRuleInput[] = [
      {
        id: "r-val-move",
        userId: "user-1",
        walletId: "w-1",
        kind: "VALUE_MOVE",
        threshold: 20, // Value moved from 10,000 to 7,000 (-30%)
        channel: "EMAIL",
        active: true,
      },
    ];

    const { triggeredAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot,
      now: new Date("2026-11-30T14:00:00Z"),
    });

    expect(triggeredAlerts).toHaveLength(1);
    expect(triggeredAlerts[0].ruleKind).toBe("VALUE_MOVE");
    expect(triggeredAlerts[0].title).toContain("Portfolio Value Moved -30.0%");
  });

  it("evaluates LIQUIDITY rule", () => {
    const rules: AlertRuleInput[] = [
      {
        id: "r-liq",
        userId: "user-1",
        walletId: "w-1",
        kind: "LIQUIDITY",
        threshold: 40,
        channel: "TELEGRAM",
        active: true,
      },
    ];

    const { triggeredAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot, // liquidity score is 35 <= 40
      now: new Date("2026-11-30T14:00:00Z"),
    });

    expect(triggeredAlerts).toHaveLength(1);
    expect(triggeredAlerts[0].ruleKind).toBe("LIQUIDITY");
    expect(triggeredAlerts[0].title).toContain("Liquidity Warning: Score Dropped to 35");
  });

  it("evaluates DUST_GROWTH rule", () => {
    const rules: AlertRuleInput[] = [
      {
        id: "r-dust",
        userId: "user-1",
        walletId: "w-1",
        kind: "DUST_GROWTH",
        threshold: 2,
        channel: "EMAIL",
        active: true,
      },
    ];

    const dustCurrSnapshot: WalletSnapshotInput = {
      ...currSnapshot,
      holdings: [
        ...currSnapshot.holdings,
        { mint: "dust1", symbol: "SPAM1", amount: 1, isDust: true, pct: 0, priceUsd: 0, valueUsd: 0 },
        { mint: "dust2", symbol: "SPAM2", amount: 1, isDust: true, pct: 0, priceUsd: 0, valueUsd: 0 },
      ],
    };

    const { triggeredAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot: dustCurrSnapshot,
      now: new Date("2026-11-30T14:00:00Z"),
    });

    expect(triggeredAlerts).toHaveLength(1);
    expect(triggeredAlerts[0].ruleKind).toBe("DUST_GROWTH");
    expect(triggeredAlerts[0].title).toContain("Dust Token Growth (+2 tokens)");
  });

  it("suppresses alerts during cooldown period", () => {
    const now = new Date("2026-11-30T14:00:00Z");
    const rules: AlertRuleInput[] = [
      {
        id: "r-score-drop",
        userId: "user-1",
        walletId: "w-1",
        kind: "SCORE_DROP",
        threshold: 8,
        channel: "EMAIL",
        active: true,
        cooldownHours: 24,
        lastFired: new Date("2026-11-30T10:00:00Z"), // Fired 4h ago
      },
    ];

    const { triggeredAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot,
      now,
    });

    expect(triggeredAlerts).toHaveLength(0);
  });

  it("tags alerts with inQuietHours accurately", () => {
    const now = new Date("2026-11-30T23:30:00Z"); // In quiet hours (22:00 -> 07:00)
    const rules: AlertRuleInput[] = [
      {
        id: "r-score-drop",
        userId: "user-1",
        walletId: "w-1",
        kind: "SCORE_DROP",
        threshold: 8,
        channel: "EMAIL",
        active: true,
      },
    ];

    const { triggeredAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot,
      now,
      userContext: { quietHoursStart: 22, quietHoursEnd: 7 },
    });

    expect(triggeredAlerts).toHaveLength(1);
    expect(triggeredAlerts[0].inQuietHours).toBe(true);
  });

  it("assigns critical severity to severe score drops", () => {
    const now = new Date("2026-11-30T23:30:00Z");
    const rules: AlertRuleInput[] = [
      {
        id: "r-score-drop-crit",
        userId: "user-1",
        walletId: "w-1",
        kind: "SCORE_DROP",
        threshold: 8,
        channel: "EMAIL",
        active: true,
      },
    ];

    // Drop of 20 points (78 -> 58) is "critical"
    const severeCurrSnapshot = {
      ...currSnapshot,
      score: { total: 58, band: "High Risk" },
    };

    const { triggeredAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot: severeCurrSnapshot,
      now,
      userContext: { quietHoursStart: 22, quietHoursEnd: 7 },
    });

    expect(triggeredAlerts).toHaveLength(1);
    expect(triggeredAlerts[0].severity).toBe("critical");
  });

  it("returns zero alerts if user is unsubscribed", () => {
    const rules: AlertRuleInput[] = [
      {
        id: "r-score-drop",
        userId: "user-1",
        walletId: "w-1",
        kind: "SCORE_DROP",
        threshold: 8,
        channel: "EMAIL",
        active: true,
      },
    ];

    const { triggeredAlerts } = evaluateAlertRules({
      rules,
      prevSnapshot,
      currSnapshot,
      now: new Date("2026-11-30T14:00:00Z"),
      userContext: { unsubscribed: true },
    });

    expect(triggeredAlerts).toHaveLength(0);
  });
});
