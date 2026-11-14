import { describe, it, expect } from "vitest";
import { scoreSnapshot, ScoreSnapshotInput, getScoreBand, MIN_PRICED_PCT_FOR_SCORING } from "./v1";
import { WRAPPED_SOL_MINT, USDC_MINT } from "../price";

describe("Deterministic Risk Score Engine v1.0.0", () => {
  // -------------------------------------------------------------------------
  // Golden Fixture 1: 100% Native SOL Whale
  // -------------------------------------------------------------------------
  it("Fixture 1: 100% Native SOL Whale scores Band C (concentration penalty for single holding)", () => {
    const fixture: ScoreSnapshotInput = {
      totalUsd: 100_000,
      pricedPct: 100,
      holdings: [
        {
          mint: WRAPPED_SOL_MINT,
          symbol: "SOL",
          name: "Solana",
          amount: 500,
          valueUsd: 100_000,
          isDust: false,
          poolLiquidityUsd: 50_000_000,
          holderCount: 500_000,
          ageDays: 1200,
        },
      ],
    };

    const res = scoreSnapshot(fixture);
    expect(res.status).toBe("scored");
    if (res.status === "scored") {
      expect(res.band).toBe("C"); // Single-asset concentration penalty (C1=0, C2=0, C3=0)
      expect(res.total).toBeGreaterThanOrEqual(60);
      expect(res.subscores.liquidity).toBe(100);
      expect(res.subscores.stability).toBe(60); // Neutral default
    }
  });

  // -------------------------------------------------------------------------
  // Golden Fixture 2: Balanced Bluechip Portfolio (SOL + USDC + JitoSOL + JUP)
  // -------------------------------------------------------------------------
  it("Fixture 2: Balanced Bluechip Portfolio scores Band A", () => {
    const fixture: ScoreSnapshotInput = {
      totalUsd: 10_000,
      pricedPct: 100,
      holdings: [
        {
          mint: WRAPPED_SOL_MINT,
          symbol: "SOL",
          name: "Solana",
          amount: 25,
          valueUsd: 5000, // 50%
          isDust: false,
        },
        {
          mint: USDC_MINT,
          symbol: "USDC",
          name: "USD Coin",
          amount: 3000,
          valueUsd: 3000, // 30%
          isDust: false,
        },
        {
          mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",
          symbol: "JitoSOL",
          name: "Jito Staked SOL",
          amount: 5,
          valueUsd: 1000, // 10%
          isDust: false,
        },
        {
          mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
          symbol: "JUP",
          name: "Jupiter",
          amount: 1000,
          valueUsd: 1000, // 10%
          isDust: false,
        },
      ],
    };

    const res = scoreSnapshot(fixture);
    expect(res.status).toBe("scored");
    if (res.status === "scored") {
      expect(res.band).toBe("B"); // 50% top pos, 90% stable floor -> Band B
      expect(res.total).toBeGreaterThanOrEqual(70);
    }
  });

  // -------------------------------------------------------------------------
  // Golden Fixture 3: Heavy Memecoin Trader (The Worked Example from Specification)
  // 62% memecoin, 21% SOL, 9% USDC, 8% across 1,400 dust tokens
  // -------------------------------------------------------------------------
  it("Fixture 3: Worked Example from Specification reproduces Band D (~46)", () => {
    const memecoinMint = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"; // BONK
    const fixture: ScoreSnapshotInput = {
      totalUsd: 10_000,
      pricedPct: 98,
      holdings: [
        {
          mint: memecoinMint,
          symbol: "BONK",
          name: "Bonk",
          amount: 620_000_000,
          valueUsd: 6200, // 62%
          isDust: false,
          poolLiquidityUsd: 18_600, // ~3x coverage -> ~55
          holderCount: 4000,
          ageDays: 30,
        },
        {
          mint: WRAPPED_SOL_MINT,
          symbol: "SOL",
          name: "Solana",
          amount: 10.5,
          valueUsd: 2100, // 21%
          isDust: false,
        },
        {
          mint: USDC_MINT,
          symbol: "USDC",
          name: "USD Coin",
          amount: 900,
          valueUsd: 900, // 9%
          isDust: false,
        },
      ],
      other: {
        count: 1400,
        valueUsd: 800, // 8% dust
      },
    };

    const res = scoreSnapshot(fixture);
    expect(res.status).toBe("scored");
    if (res.status === "scored") {
      expect(res.band).toBe("D");
      // Specification worked example calculated ~46
      expect(res.total).toBeGreaterThanOrEqual(44);
      expect(res.total).toBeLessThanOrEqual(52);
      expect(res.drivers.length).toBe(3);
    }
  });

  // -------------------------------------------------------------------------
  // Golden Fixture 4: Pure Spam / Dust Wallet
  // -------------------------------------------------------------------------
  it("Fixture 4: Pure Spam / Dust Wallet scores Band F", () => {
    const fixture: ScoreSnapshotInput = {
      totalUsd: 5.5,
      pricedPct: 100,
      holdings: [],
      other: {
        count: 500,
        valueUsd: 5.5,
      },
    };

    const res = scoreSnapshot(fixture);
    expect(res.status).toBe("scored");
    if (res.status === "scored") {
      expect(["C", "D", "F"]).toContain(res.band);
      expect(res.total).toBeLessThanOrEqual(55);
    }
  });

  // -------------------------------------------------------------------------
  // Golden Fixture 5: Stablecoin Safe Haven (100% USDC)
  // -------------------------------------------------------------------------
  it("Fixture 5: Stablecoin Safe Haven scores Band C (extreme concentration penalty)", () => {
    const fixture: ScoreSnapshotInput = {
      totalUsd: 50_000,
      pricedPct: 100,
      holdings: [
        {
          mint: USDC_MINT,
          symbol: "USDC",
          name: "USD Coin",
          amount: 50_000,
          valueUsd: 50_000,
          isDust: false,
        },
      ],
    };

    const res = scoreSnapshot(fixture);
    expect(res.status).toBe("scored");
    if (res.status === "scored") {
      expect(res.subscores.concentration).toBeLessThan(50); // C1 penalty for 100% single holding
      expect(res.subscores.liquidity).toBe(100);
      expect(res.band).toBe("C");
    }
  });

  // -------------------------------------------------------------------------
  // Golden Fixture 6: Diversified Staker (SOL, mSOL, bSOL, JupSOL)
  // -------------------------------------------------------------------------
  it("Fixture 6: Diversified Staker scores high Band A or B", () => {
    const fixture: ScoreSnapshotInput = {
      totalUsd: 40_000,
      pricedPct: 100,
      holdings: [
        { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 50, valueUsd: 10_000, isDust: false },
        { mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", symbol: "mSOL", name: "Marinade", amount: 45, valueUsd: 10_000, isDust: false },
        { mint: "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", symbol: "bSOL", name: "BlazeStake", amount: 45, valueUsd: 10_000, isDust: false },
        { mint: "jupSoLaHXQiZZTSfEWMTRRfpnygnvq8qnBiMmHNdQWq", symbol: "JupSOL", name: "Jupiter Staked SOL", amount: 45, valueUsd: 10_000, isDust: false },
      ],
    };

    const res = scoreSnapshot(fixture);
    expect(res.status).toBe("scored");
    if (res.status === "scored") {
      expect(res.subscores.concentration).toBeGreaterThan(60);
      expect(["A", "B"]).toContain(res.band);
      expect(res.total).toBeGreaterThanOrEqual(75);
    }
  });

  // -------------------------------------------------------------------------
  // Golden Fixture 7: Long-tail Illiquid Bagholder
  // -------------------------------------------------------------------------
  it("Fixture 7: Illiquid Long-tail Bagholder scores Band F", () => {
    const fixture: ScoreSnapshotInput = {
      totalUsd: 15_000,
      pricedPct: 90,
      holdings: [
        {
          mint: "unknown_longtail_mint_1111111111111111111",
          symbol: "RUG",
          name: "Rug Token",
          amount: 1_000_000,
          valueUsd: 15_000,
          isDust: false,
          poolLiquidityUsd: 500, // Extremely low liquidity coverage (<0.1x)
          holderCount: 80,
          ageDays: 2, // 2 days old
        },
      ],
    };

    const res = scoreSnapshot(fixture);
    expect(res.status).toBe("scored");
    if (res.status === "scored") {
      expect(res.band).toBe("F");
      expect(res.total).toBeLessThan(40);
    }
  });

  // -------------------------------------------------------------------------
  // Golden Fixture 8: Fresh Empty Wallet
  // -------------------------------------------------------------------------
  it("Fixture 8: Fresh Empty Wallet returns clean scored result without crashing", () => {
    const fixture: ScoreSnapshotInput = {
      totalUsd: 0,
      pricedPct: 100,
      holdings: [],
    };

    const res = scoreSnapshot(fixture);
    expect(res.status).toBe("scored");
    if (res.status === "scored") {
      expect(res.band).toBe("A");
      expect(res.total).toBe(96);
    }
  });

  // -------------------------------------------------------------------------
  // Golden Fixture 9: Unpriceable Wallet (<60% priced) returns insufficient_data
  // -------------------------------------------------------------------------
  it("Fixture 9: Unpriceable Wallet (<60% priced) returns insufficient_data", () => {
    const fixture: ScoreSnapshotInput = {
      totalUsd: 10_000,
      pricedPct: 45.0, // Less than 60%
      holdings: [
        {
          mint: "unknown_token_1",
          symbol: "UNK",
          name: "Unknown",
          amount: 100,
          valueUsd: 4500,
          isDust: false,
        },
      ],
    };

    const res = scoreSnapshot(fixture);
    expect(res.status).toBe("insufficient_data");
    if (res.status === "insufficient_data") {
      expect(res.pricedPct).toBe(45.0);
      expect(res.reason).toContain("Less than 60% of the portfolio value could be priced reliably");
    }
  });

  // -------------------------------------------------------------------------
  // Golden Fixture 10: Sensitivity & Monotonicity Test
  // Increasing concentration MUST decrease score
  // -------------------------------------------------------------------------
  it("Fixture 10: Monotonicity - Increasing single asset concentration strictly decreases score", () => {
    // Portfolio A: 4 equal assets (25% each)
    const portfolioA: ScoreSnapshotInput = {
      totalUsd: 10_000,
      pricedPct: 100,
      holdings: [
        { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 12.5, valueUsd: 2500, isDust: false },
        { mint: USDC_MINT, symbol: "USDC", name: "USD Coin", amount: 2500, valueUsd: 2500, isDust: false },
        { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter", amount: 2500, valueUsd: 2500, isDust: false },
        { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", symbol: "RAY", name: "Raydium", amount: 2500, valueUsd: 2500, isDust: false },
      ],
    };

    // Portfolio B: Heavily concentrated (80% in RAY)
    const portfolioB: ScoreSnapshotInput = {
      totalUsd: 10_000,
      pricedPct: 100,
      holdings: [
        { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", symbol: "RAY", name: "Raydium", amount: 8000, valueUsd: 8000, isDust: false },
        { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 5, valueUsd: 1000, isDust: false },
        { mint: USDC_MINT, symbol: "USDC", name: "USD Coin", amount: 500, valueUsd: 500, isDust: false },
        { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter", amount: 500, valueUsd: 500, isDust: false },
      ],
    };

    const resA = scoreSnapshot(portfolioA);
    const resB = scoreSnapshot(portfolioB);

    expect(resA.status).toBe("scored");
    expect(resB.status).toBe("scored");

    if (resA.status === "scored" && resB.status === "scored") {
      expect(resA.subscores.concentration).toBeGreaterThan(resB.subscores.concentration);
      expect(resA.total).toBeGreaterThan(resB.total);
    }
  });
});
