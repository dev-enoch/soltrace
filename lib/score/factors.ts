/**
 * Pure factor calculation functions for Soltrace Risk Engine (v1.0.0).
 *
 * All functions are pure: no network calls, no Date.now(), fully deterministic.
 */

import {
  isStablecoin,
  isLiquidStakingToken,
  isStableFloor,
  isMemecoin,
  isTop300,
  isVerifiedProgram,
} from "./taxonomy";

export interface ScoreHoldingInput {
  mint: string;
  symbol: string | null;
  name: string | null;
  amount: number;
  valueUsd: number | null;
  isDust: boolean;
  programId?: string | null;
  poolLiquidityUsd?: number | null;
  holderCount?: number | null;
  ageDays?: number | null;
}

export interface ScoreHistoryInput {
  scores14d?: number[];
  prevHoldings7d?: Array<{ mint: string; valueUsd: number }>;
}

export interface FactorValues {
  // Concentration
  c1_topPosition: number;
  c2_top3Positions: number;
  c3_hhi: number;
  c4_stableFloor: number;
  // Liquidity
  l1_liquidityCoverage: number;
  l2_unknownLiquidity: number;
  l3_dustDrag: number;
  // Composition
  m1_memecoinShare: number;
  m2_longTailShare: number;
  m3_spamRatio: number;
  m4_stableShare: number;
  // Quality
  q1_pricedShare: number;
  q2_verifiedPrograms: number;
  q3_holderBreadth: number;
  q4_age: number;
  // Stability
  s1_scoreVolatility: number;
  s2_turnover: number;
  s3_drift: number;
}

export interface RawFactorInputs {
  topPositionPct: number;
  top3PositionsPct: number;
  hhi: number;
  stableFloorPct: number;
  liquidityCoverageRatio: number;
  unknownLiquidityPct: number;
  dustValueUsd: number;
  memecoinPct: number;
  longTailPct: number;
  spamRatioPct: number;
  stablePct: number;
  pricedPct: number;
  verifiedProgramsPct: number;
  medianHolders: number;
  medianAgeDays: number;
  scoreStdDev: number | null;
  turnoverPct: number | null;
  top1DriftPct: number | null;
}

function clamp(val: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, val));
}

// ---------------------------------------------------------------------------
// 1. Concentration Factors (C1 - C4)
// ---------------------------------------------------------------------------

/**
 * C1: Top position as percent of priced value.
 * 100 at <= 10%; 0 at >= 80%; linear between.
 */
export function computeC1(topPct: number): number {
  if (topPct <= 10) return 100;
  if (topPct >= 80) return 0;
  return clamp(100 - ((topPct - 10) / (80 - 10)) * 100);
}

/**
 * C2: Sum of top 3 positions percent.
 * 100 at <= 35%; 0 at >= 95%; linear between.
 */
export function computeC2(top3Pct: number): number {
  if (top3Pct <= 35) return 100;
  if (top3Pct >= 95) return 0;
  return clamp(100 - ((top3Pct - 35) / (95 - 35)) * 100);
}

/**
 * C3: Herfindahl-Hirschman Index (HHI) over holdings.
 * 100 at HHI <= 0.05; 0 at >= 0.50; linear between.
 */
export function computeC3(hhi: number): number {
  if (hhi <= 0.05) return 100;
  if (hhi >= 0.5) return 0;
  return clamp(100 - ((hhi - 0.05) / (0.5 - 0.05)) * 100);
}

/**
 * C4: Stable floor (Stablecoins + SOL + LST share).
 * 100 at >= 40%; 0 at 0%; linear between.
 */
export function computeC4(stableFloorPct: number): number {
  if (stableFloorPct >= 40) return 100;
  if (stableFloorPct <= 0) return 0;
  return clamp((stableFloorPct / 40) * 100);
}

export function computeConcentration(c1: number, c2: number, c3: number, c4: number): number {
  return 0.35 * c1 + 0.3 * c2 + 0.2 * c3 + 0.15 * c4;
}

// ---------------------------------------------------------------------------
// 2. Liquidity Factors (L1 - L3)
// ---------------------------------------------------------------------------

/**
 * L1: Liquidity coverage ratio (pool liquidity / position value for top 10).
 * 100 at >= 20x; 0 at < 1x; linear between.
 */
export function computeL1(coverageRatio: number): number {
  if (coverageRatio >= 20) return 100;
  if (coverageRatio < 1) return 0;
  return clamp(((coverageRatio - 1) / (20 - 1)) * 100);
}

/**
 * L2: Unknown liquidity (value share in tokens with no pool data).
 * 100 at 0%; 0 at >= 50%; linear between.
 */
export function computeL2(unknownLiquidityPct: number): number {
  if (unknownLiquidityPct <= 0) return 100;
  if (unknownLiquidityPct >= 50) return 0;
  return clamp(100 - (unknownLiquidityPct / 50) * 100);
}

/**
 * L3: Dust drag (value share under $1 per holding).
 * Mild penalty capped at 15 points.
 */
export function computeL3(dustSharePct: number): number {
  const penalty = Math.min(15, dustSharePct * 3);
  return clamp(100 - penalty);
}

export function computeLiquidity(l1: number, l2: number, l3: number): number {
  return 0.55 * l1 + 0.35 * l2 + 0.1 * l3;
}

// ---------------------------------------------------------------------------
// 3. Composition Factors (M1 - M4)
// ---------------------------------------------------------------------------

/**
 * M1: Memecoin share of value.
 * 100 at <= 5%; 0 at >= 60%; linear between.
 */
export function computeM1(memecoinPct: number): number {
  if (memecoinPct <= 5) return 100;
  if (memecoinPct >= 60) return 0;
  return clamp(100 - ((memecoinPct - 5) / (60 - 5)) * 100);
}

/**
 * M2: Long-tail share (outside curated top-300).
 * 100 at <= 10%; 0 at >= 70%; linear between.
 */
export function computeM2(longTailPct: number): number {
  if (longTailPct <= 10) return 100;
  if (longTailPct >= 70) return 0;
  return clamp(100 - ((longTailPct - 10) / (70 - 10)) * 100);
}

/**
 * M3: Spam ratio (count of dust tokens / total tokens).
 * 100 at <= 10%; 0 at >= 80%; linear between.
 */
export function computeM3(spamRatioPct: number): number {
  if (spamRatioPct <= 10) return 100;
  if (spamRatioPct >= 80) return 0;
  return clamp(100 - ((spamRatioPct - 10) / (80 - 10)) * 100);
}

/**
 * M4: Stable share of value.
 * 100 at 20% to 60%; falls outside that band.
 */
export function computeM4(stablePct: number): number {
  if (stablePct >= 20 && stablePct <= 60) return 100;
  if (stablePct < 20) {
    return clamp((stablePct / 20) * 100);
  }
  // Above 60%: gradually decays to 0 at 100%
  return clamp(100 - ((stablePct - 60) / 40) * 100);
}

export function computeComposition(m1: number, m2: number, m3: number, m4: number): number {
  return 0.35 * m1 + 0.3 * m2 + 0.2 * m3 + 0.15 * m4;
}

// ---------------------------------------------------------------------------
// 4. Quality Factors (Q1 - Q4)
// ---------------------------------------------------------------------------

/**
 * Q1: Priced share (pricedPct).
 * Linear 0 to 100.
 */
export function computeQ1(pricedPct: number): number {
  return clamp(pricedPct);
}

/**
 * Q2: Verified programs share.
 * 100 at >= 90%; linear below.
 */
export function computeQ2(verifiedPct: number): number {
  if (verifiedPct >= 90) return 100;
  return clamp((verifiedPct / 90) * 100);
}

/**
 * Q3: Holder breadth (median holders for top 5 tokens, log-scaled).
 * 100 at >= 10,000; 0 at < 100.
 */
export function computeQ3(medianHolders: number): number {
  if (medianHolders >= 10_000) return 100;
  if (medianHolders < 100) return 0;
  const logVal = Math.log10(medianHolders); // 2 to 4
  return clamp(((logVal - 2) / (4 - 2)) * 100);
}

/**
 * Q4: Age (median age of top 5 positions in days).
 * 100 at >= 180 days; 0 at < 7 days; linear between.
 */
export function computeQ4(medianAgeDays: number): number {
  if (medianAgeDays >= 180) return 100;
  if (medianAgeDays < 7) return 0;
  return clamp(((medianAgeDays - 7) / (180 - 7)) * 100);
}

export function computeQuality(q1: number, q2: number, q3: number, q4: number): number {
  return 0.4 * q1 + 0.25 * q2 + 0.2 * q3 + 0.15 * q4;
}

// ---------------------------------------------------------------------------
// 5. Stability Factors (S1 - S3)
// ---------------------------------------------------------------------------

/**
 * S1: Score volatility (std dev of score over 14 days).
 * 100 at < 5; 0 at > 35; linear between. Neutral 60 if no history.
 */
export function computeS1(stdDev: number | null): number {
  if (stdDev === null || isNaN(stdDev)) return 60; // Neutral default for new wallets
  if (stdDev <= 5) return 100;
  if (stdDev >= 35) return 0;
  return clamp(100 - ((stdDev - 5) / (35 - 5)) * 100);
}

/**
 * S2: Turnover (value-weighted change versus 7 days ago).
 * 100 at < 20%; 0 at > 100%; linear between. Neutral 60 if no history.
 */
export function computeS2(turnoverPct: number | null): number {
  if (turnoverPct === null || isNaN(turnoverPct)) return 60;
  if (turnoverPct <= 20) return 100;
  if (turnoverPct >= 100) return 0;
  return clamp(100 - ((turnoverPct - 20) / (100 - 20)) * 100);
}

/**
 * S3: Drift (change in top-1 concentration versus 7 days ago).
 * Penalty for rapid concentration. Neutral 60 if no history.
 */
export function computeS3(driftPct: number | null): number {
  if (driftPct === null || isNaN(driftPct)) return 60;
  // Penalty begins if top position concentrated by more than 10%
  if (driftPct <= 0) return 100;
  if (driftPct >= 50) return 0;
  return clamp(100 - (driftPct / 50) * 100);
}

export function computeStability(s1: number, s2: number, s3: number): number {
  return 0.45 * s1 + 0.4 * s2 + 0.15 * s3;
}
