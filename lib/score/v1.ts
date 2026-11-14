/**
 * Soltrace Deterministic Risk Scoring Engine v1.0.0
 *
 * Implements the deterministic 0-100 risk score, 5 sub-scores,
 * risk bands (A-F), and factor driver generation.
 *
 * Pure function: No network calls, no Date.now().
 */

import {
  computeC1,
  computeC2,
  computeC3,
  computeC4,
  computeConcentration,
  computeL1,
  computeL2,
  computeL3,
  computeLiquidity,
  computeM1,
  computeM2,
  computeM3,
  computeM4,
  computeComposition,
  computeQ1,
  computeQ2,
  computeQ3,
  computeQ4,
  computeQuality,
  computeS1,
  computeS2,
  computeS3,
  computeStability,
  FactorValues,
  RawFactorInputs,
  ScoreHoldingInput,
  ScoreHistoryInput,
} from "./factors";
import {
  isStablecoin,
  isLiquidStakingToken,
  isStableFloor,
  isMemecoin,
  isTop300,
  isVerifiedProgram,
} from "./taxonomy";

export const SCORE_VERSION = "1.0.0";
export const MIN_PRICED_PCT_FOR_SCORING = 60.0;

export type RiskBand = "A" | "B" | "C" | "D" | "F";

export interface ScoreDriver {
  factor: string;
  impact: "positive" | "negative" | "neutral";
  text: string;
}

export interface ScoreSubscores {
  concentration: number;
  liquidity: number;
  composition: number;
  quality: number;
  stability: number;
}

export type ScoreResult =
  | {
      status: "scored";
      scoreVersion: string;
      total: number;
      band: RiskBand;
      subscores: ScoreSubscores;
      drivers: ScoreDriver[];
      factors: FactorValues;
      rawInputs: RawFactorInputs;
    }
  | {
      status: "insufficient_data";
      scoreVersion: string;
      reason: string;
      pricedPct: number;
    };

export interface ScoreSnapshotInput {
  totalUsd: number;
  pricedPct: number;
  holdings: ScoreHoldingInput[];
  other?: {
    count: number;
    valueUsd: number;
  };
}

/**
 * Determines the letter band from the numeric score:
 * A: 85 - 100
 * B: 70 - 84
 * C: 55 - 69
 * D: 40 - 54
 * F: < 40
 */
export function getScoreBand(score: number): RiskBand {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 40) return "D";
  return "F";
}

/**
 * Pure scoring function: takes snapshot holdings and optional historical data,
 * returns deterministic ScoreResult.
 */
export function scoreSnapshot(
  snapshot: ScoreSnapshotInput,
  history?: ScoreHistoryInput
): ScoreResult {
  const { totalUsd, pricedPct, holdings, other } = snapshot;

  // 1. Refuse to score if pricedPct < 60%
  if (pricedPct < MIN_PRICED_PCT_FOR_SCORING) {
    return {
      status: "insufficient_data",
      scoreVersion: SCORE_VERSION,
      reason: `Less than ${MIN_PRICED_PCT_FOR_SCORING}% of the portfolio value could be priced reliably (${pricedPct}% priced).`,
      pricedPct,
    };
  }

  // Handle completely empty fresh wallet (0 balance and 0 dust)
  const totalDustCount = (other?.count ?? 0) + holdings.filter((h) => h.isDust).length;
  if (totalUsd <= 0 && totalDustCount === 0) {
    const neutralSubscores: ScoreSubscores = {
      concentration: 100,
      liquidity: 100,
      composition: 100,
      quality: 100,
      stability: 60,
    };
    return {
      status: "scored",
      scoreVersion: SCORE_VERSION,
      total: 96,
      band: "A",
      subscores: neutralSubscores,
      drivers: [
        {
          factor: "C1",
          impact: "positive",
          text: "Fresh wallet with zero exposure to high-risk assets.",
        },
      ],
      factors: {
        c1_topPosition: 100,
        c2_top3Positions: 100,
        c3_hhi: 100,
        c4_stableFloor: 100,
        l1_liquidityCoverage: 100,
        l2_unknownLiquidity: 100,
        l3_dustDrag: 100,
        m1_memecoinShare: 100,
        m2_longTailShare: 100,
        m3_spamRatio: 100,
        m4_stableShare: 100,
        q1_pricedShare: 100,
        q2_verifiedPrograms: 100,
        q3_holderBreadth: 100,
        q4_age: 100,
        s1_scoreVolatility: 60,
        s2_turnover: 60,
        s3_drift: 60,
      },
      rawInputs: {
        topPositionPct: 0,
        top3PositionsPct: 0,
        hhi: 0,
        stableFloorPct: 100,
        liquidityCoverageRatio: 100,
        unknownLiquidityPct: 0,
        dustValueUsd: 0,
        memecoinPct: 0,
        longTailPct: 0,
        spamRatioPct: 0,
        stablePct: 0,
        pricedPct: 100,
        verifiedProgramsPct: 100,
        medianHolders: 10000,
        medianAgeDays: 180,
        scoreStdDev: null,
        turnoverPct: null,
        top1DriftPct: null,
      },
    };
  }

  // 2. Compute Raw Factor Inputs from Snapshot
  const nonDust = holdings.filter((h) => !h.isDust);
  const totalPricedValue = nonDust.reduce(
    (sum, h) => sum + (h.valueUsd ?? 0),
    0
  );
  const effectiveTotal = Math.max(totalUsd, totalPricedValue, 0.0001);

  // Sort nonDust by value descending
  const sorted = [...nonDust].sort(
    (a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0)
  );

  // Dust calculation
  const dustVal =
    (other?.valueUsd ?? 0) +
    holdings.filter((h) => h.isDust).reduce((s, h) => s + (h.valueUsd ?? 0), 0);

  // C1: Top Position %
  const topVal = sorted[0]?.valueUsd ?? (dustVal > 0 ? dustVal : 0);
  const topPositionPct =
    sorted.length > 0
      ? Math.round((topVal / effectiveTotal) * 1000) / 10
      : 100; // 100% concentrated in dust if no non-dust holdings exist

  // C2: Top 3 Positions %
  const top3Val = sorted
    .slice(0, 3)
    .reduce((sum, h) => sum + (h.valueUsd ?? 0), 0);
  const top3PositionsPct =
    sorted.length > 0
      ? Math.round((top3Val / effectiveTotal) * 1000) / 10
      : 100;

  // C3: HHI (Herfindahl-Hirschman Index)
  let hhi = 0;
  if (sorted.length > 0) {
    for (const h of sorted) {
      const share = (h.valueUsd ?? 0) / effectiveTotal;
      hhi += share * share;
    }
  } else {
    hhi = 1.0;
  }
  hhi = Math.round(hhi * 1000) / 1000;

  // C4: Stable Floor (Stables + Native SOL + LSTs)
  let stableFloorVal = 0;
  let stableOnlyVal = 0;
  let memecoinVal = 0;
  let longTailVal = 0;
  let verifiedProgramVal = 0;
  let totalLiquidityWeighted = 0;
  let liquidityCount = 0;
  let unknownLiquidityVal = 0;

  const top10 = sorted.slice(0, 10);
  for (const h of top10) {
    const val = h.valueUsd ?? 0;
    // For stable floor / top 10: pool liquidity check
    if (isStableFloor(h.mint)) {
      totalLiquidityWeighted += 20 * val; // Deeper than 20x for major tokens
      liquidityCount += val;
    } else if (h.poolLiquidityUsd !== null && h.poolLiquidityUsd !== undefined) {
      const ratio = val > 0 ? h.poolLiquidityUsd / val : 20;
      totalLiquidityWeighted += Math.min(20, ratio) * val;
      liquidityCount += val;
    } else {
      unknownLiquidityVal += val;
    }
  }

  for (const h of sorted) {
    const val = h.valueUsd ?? 0;
    if (isStableFloor(h.mint)) {
      stableFloorVal += val;
    }
    if (isStablecoin(h.mint)) {
      stableOnlyVal += val;
    }
    if (isMemecoin(h.mint, h.symbol)) {
      memecoinVal += val;
    }
    if (!isTop300(h.mint)) {
      longTailVal += val;
    }
    if (isVerifiedProgram(h.programId)) {
      verifiedProgramVal += val;
    }
  }

  const stableFloorPct =
    Math.round((stableFloorVal / effectiveTotal) * 1000) / 10;
  const stablePct = Math.round((stableOnlyVal / effectiveTotal) * 1000) / 10;
  const memecoinPct = Math.round((memecoinVal / effectiveTotal) * 1000) / 10;
  const longTailPct = Math.round((longTailVal / effectiveTotal) * 1000) / 10;
  const verifiedProgramsPct =
    Math.round((verifiedProgramVal / effectiveTotal) * 1000) / 10;

  // Liquidity L1 & L2
  const liquidityCoverageRatio =
    liquidityCount > 0
      ? Math.round((totalLiquidityWeighted / liquidityCount) * 10) / 10
      : 20;
  const unknownLiquidityPct =
    Math.round((unknownLiquidityVal / effectiveTotal) * 1000) / 10;

  // Dust & Spam M3 & L3
  const dustCount = (other?.count ?? 0) + holdings.filter((h) => h.isDust).length;
  const totalTokenCount = holdings.length + (other?.count ?? 0);
  const spamRatioPct =
    totalTokenCount > 0
      ? Math.round((dustCount / totalTokenCount) * 1000) / 10
      : 0;
  const dustSharePct =
    effectiveTotal > 0 ? (dustVal / effectiveTotal) * 100 : 0;

  // Quality Q3 & Q4: top 5 positions
  const top5 = sorted.slice(0, 5);
  const holderCounts = top5
    .map((h) => h.holderCount)
    .filter((c): c is number => c !== null && c !== undefined && c > 0)
    .sort((a, b) => a - b);
  const medianHolders =
    holderCounts.length > 0
      ? holderCounts[Math.floor(holderCounts.length / 2)]
      : 10_000; // Default to healthy if unprovided

  const ageDaysList = top5
    .map((h) => h.ageDays)
    .filter((a): a is number => a !== null && a !== undefined && a >= 0)
    .sort((a, b) => a - b);
  const medianAgeDays =
    ageDaysList.length > 0
      ? ageDaysList[Math.floor(ageDaysList.length / 2)]
      : 180; // Default to mature if unprovided

  // Stability S1 - S3
  let scoreStdDev: number | null = null;
  if (history?.scores14d && history.scores14d.length > 1) {
    const scores = history.scores14d;
    const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
    const variance =
      scores.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / scores.length;
    scoreStdDev = Math.sqrt(variance);
  }

  let turnoverPct: number | null = null;
  let top1DriftPct: number | null = null;
  if (history?.prevHoldings7d && history.prevHoldings7d.length > 0) {
    // Turnover calculation
    const prevMap = new Map(
      history.prevHoldings7d.map((h) => [h.mint, h.valueUsd])
    );
    let delta = 0;
    for (const h of sorted) {
      const prevVal = prevMap.get(h.mint) ?? 0;
      delta += Math.abs((h.valueUsd ?? 0) - prevVal);
    }
    turnoverPct = (delta / (2 * effectiveTotal)) * 100;

    // Top 1 drift
    const prevTopVal = history.prevHoldings7d[0]?.valueUsd ?? 0;
    const prevTotal = history.prevHoldings7d.reduce(
      (s, h) => s + h.valueUsd,
      0
    );
    const prevTopPct =
      prevTotal > 0 ? (prevTopVal / prevTotal) * 100 : 0;
    top1DriftPct = Math.max(0, topPositionPct - prevTopPct);
  }

  // 3. Compute Individual Factors
  const factors: FactorValues = {
    c1_topPosition: computeC1(topPositionPct),
    c2_top3Positions: computeC2(top3PositionsPct),
    c3_hhi: computeC3(hhi),
    c4_stableFloor: computeC4(stableFloorPct),
    l1_liquidityCoverage: computeL1(liquidityCoverageRatio),
    l2_unknownLiquidity: computeL2(unknownLiquidityPct),
    l3_dustDrag: computeL3(dustSharePct),
    m1_memecoinShare: computeM1(memecoinPct),
    m2_longTailShare: computeM2(longTailPct),
    m3_spamRatio: computeM3(spamRatioPct),
    m4_stableShare: computeM4(stablePct),
    q1_pricedShare: computeQ1(pricedPct),
    q2_verifiedPrograms: computeQ2(verifiedProgramsPct),
    q3_holderBreadth: computeQ3(medianHolders),
    q4_age: computeQ4(medianAgeDays),
    s1_scoreVolatility: computeS1(scoreStdDev),
    s2_turnover: computeS2(turnoverPct),
    s3_drift: computeS3(top1DriftPct),
  };

  // 4. Compute Subscores
  const concentration = computeConcentration(
    factors.c1_topPosition,
    factors.c2_top3Positions,
    factors.c3_hhi,
    factors.c4_stableFloor
  );

  const liquidity = computeLiquidity(
    factors.l1_liquidityCoverage,
    factors.l2_unknownLiquidity,
    factors.l3_dustDrag
  );

  const composition = computeComposition(
    factors.m1_memecoinShare,
    factors.m2_longTailShare,
    factors.m3_spamRatio,
    factors.m4_stableShare
  );

  const quality = computeQuality(
    factors.q1_pricedShare,
    factors.q2_verifiedPrograms,
    factors.q3_holderBreadth,
    factors.q4_age
  );

  const stability = computeStability(
    factors.s1_scoreVolatility,
    factors.s2_turnover,
    factors.s3_drift
  );

  // 5. Total Score = 0.30*Concentration + 0.25*Liquidity + 0.20*Composition + 0.15*Quality + 0.10*Stability
  const weightedTotal =
    0.3 * concentration +
    0.25 * liquidity +
    0.2 * composition +
    0.15 * quality +
    0.1 * stability;

  const total = Math.round(weightedTotal);
  const band = getScoreBand(total);

  // 6. Generate Top 3 Drivers (from the factor table, not invented)
  const candidateDrivers: ScoreDriver[] = [];

  // Concentration drivers
  if (topPositionPct >= 50) {
    candidateDrivers.push({
      factor: "C1",
      impact: "negative",
      text: `${topPositionPct}% of your portfolio is in a single token.`,
    });
  } else if (topPositionPct <= 15) {
    candidateDrivers.push({
      factor: "C1",
      impact: "positive",
      text: `Healthy diversification: top asset represents only ${topPositionPct}% of value.`,
    });
  }

  // Stable floor driver
  if (stableFloorPct >= 40) {
    candidateDrivers.push({
      factor: "C4",
      impact: "positive",
      text: `Solid ${stableFloorPct}% capital allocation in resilient assets (SOL and Stables).`,
    });
  } else if (stableFloorPct < 10) {
    candidateDrivers.push({
      factor: "C4",
      impact: "negative",
      text: `Low stable floor: under 10% held in SOL or stablecoins.`,
    });
  }

  // Memecoin driver
  if (memecoinPct >= 30) {
    candidateDrivers.push({
      factor: "M1",
      impact: "negative",
      text: `${memecoinPct}% of portfolio is held in high-volatility memecoins.`,
    });
  }

  // Dust & Spam driver
  if (dustCount > 50 && spamRatioPct >= 50) {
    candidateDrivers.push({
      factor: "M3",
      impact: "negative",
      text: `${dustCount.toLocaleString()} spam and dust tokens clutter your portfolio approvals.`,
    });
  }

  // Liquidity coverage driver
  if (factors.l1_liquidityCoverage >= 80) {
    candidateDrivers.push({
      factor: "L1",
      impact: "positive",
      text: `Your top positions have deep on-chain exit liquidity.`,
    });
  } else if (factors.l1_liquidityCoverage <= 30) {
    candidateDrivers.push({
      factor: "L1",
      impact: "negative",
      text: `Thin DEX liquidity could result in high slippage when exiting top positions.`,
    });
  }

  // Fallback drivers to ensure at least 3
  if (candidateDrivers.length < 3) {
    if (factors.q1_pricedShare >= 90) {
      candidateDrivers.push({
        factor: "Q1",
        impact: "positive",
        text: `${Math.round(pricedPct)}% of assets verified and priced via decentralized oracles.`,
      });
    }
  }
  if (candidateDrivers.length < 3) {
    candidateDrivers.push({
      factor: "S1",
      impact: "neutral",
      text: `Score computed under deterministic risk engine v${SCORE_VERSION}.`,
    });
  }

  const drivers = candidateDrivers.slice(0, 3);

  return {
    status: "scored",
    scoreVersion: SCORE_VERSION,
    total,
    band,
    subscores: {
      concentration: Math.round(concentration * 10) / 10,
      liquidity: Math.round(liquidity * 10) / 10,
      composition: Math.round(composition * 10) / 10,
      quality: Math.round(quality * 10) / 10,
      stability: Math.round(stability * 10) / 10,
    },
    drivers,
    factors,
    rawInputs: {
      topPositionPct,
      top3PositionsPct,
      hhi,
      stableFloorPct,
      liquidityCoverageRatio,
      unknownLiquidityPct,
      dustValueUsd: dustVal,
      memecoinPct,
      longTailPct,
      spamRatioPct,
      stablePct,
      pricedPct,
      verifiedProgramsPct,
      medianHolders,
      medianAgeDays,
      scoreStdDev,
      turnoverPct,
      top1DriftPct,
    },
  };
}
