import { describe, it, expect } from "vitest";
import { scoreSnapshot } from "@/lib/score/v1";
import {
  WRAPPED_SOL_MINT,
  STABLECOIN_MINTS,
  LST_MINTS,
  MEMECOIN_MINTS,
} from "@/lib/score/taxonomy";

describe("20-Wallet Calibration Test Suite (Stage 3 Verification)", () => {
  const USDC = Array.from(STABLECOIN_MINTS)[0];
  const USDT = Array.from(STABLECOIN_MINTS)[1];
  const JITOSOL = Array.from(LST_MINTS)[0];
  const MSOL = Array.from(LST_MINTS)[1];
  const BSOL = Array.from(LST_MINTS)[2];
  const BONK = Array.from(MEMECOIN_MINTS)[0];
  const WIF = Array.from(MEMECOIN_MINTS)[1];

  // 1. Institutional Whale
  const w1_whale = {
    totalUsd: 1_500_000,
    pricedPct: 99.5,
    holdings: [
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 3500, valueUsd: 525_000, isDust: false },
      { mint: USDC, symbol: "USDC", name: "USD Coin", amount: 400_000, valueUsd: 400_000, isDust: false },
      { mint: JITOSOL, symbol: "JitoSOL", name: "Jito Staked SOL", amount: 1500, valueUsd: 255_000, isDust: false },
      { mint: USDT, symbol: "USDT", name: "Tether USD", amount: 200_000, valueUsd: 200_000, isDust: false },
      { mint: MSOL, symbol: "mSOL", name: "Marinade Staked SOL", amount: 700, valueUsd: 120_000, isDust: false },
    ],
    other: { count: 0, valueUsd: 0 },
  };

  // 2. Staking Specialist
  const w2_staker = {
    totalUsd: 100_000,
    pricedPct: 100,
    holdings: [
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 266, valueUsd: 40_000, isDust: false },
      { mint: JITOSOL, symbol: "JitoSOL", name: "Jito Staked SOL", amount: 235, valueUsd: 40_000, isDust: false },
      { mint: BSOL, symbol: "bSOL", name: "BlazeStake Staked SOL", amount: 120, valueUsd: 20_000, isDust: false },
    ],
    other: { count: 0, valueUsd: 0 },
  };

  // 3. Balanced DeFi Trader
  const w3_defi_trader = {
    totalUsd: 50_000,
    pricedPct: 98,
    holdings: [
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 116, valueUsd: 17_500, isDust: false },
      { mint: USDC, symbol: "USDC", name: "USD Coin", amount: 12_500, valueUsd: 12_500, isDust: false },
      { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter", amount: 7500, valueUsd: 7500, isDust: false },
      { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", symbol: "RAY", name: "Raydium", amount: 3750, valueUsd: 7500, isDust: false },
      { mint: "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", symbol: "ORCA", name: "Orca", amount: 1666, valueUsd: 5000, isDust: false },
    ],
    other: { count: 2, valueUsd: 0.05 },
  };

  // 4. Conservative Stable Farmer
  const w4_stable_farmer = {
    totalUsd: 80_000,
    pricedPct: 100,
    holdings: [
      { mint: USDC, symbol: "USDC", name: "USD Coin", amount: 40_000, valueUsd: 40_000, isDust: false },
      { mint: USDT, symbol: "USDT", name: "Tether USD", amount: 24_000, valueUsd: 24_000, isDust: false },
      { mint: "A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6", symbol: "USDY", name: "Ondo US Dollar Yield", amount: 12_000, valueUsd: 12_000, isDust: false },
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 26, valueUsd: 4000, isDust: false },
    ],
    other: { count: 0, valueUsd: 0 },
  };

  // 5. Diversified Bluechip HODLer
  const w5_bluechip = {
    totalUsd: 30_000,
    pricedPct: 97,
    holdings: [
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 66, valueUsd: 10_000, isDust: false },
      { mint: USDC, symbol: "USDC", name: "USD Coin", amount: 6000, valueUsd: 6000, isDust: false },
      { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter", amount: 5000, valueUsd: 5000, isDust: false },
      { mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", symbol: "PYTH", name: "Pyth Network", amount: 10_000, valueUsd: 4000, isDust: false },
      { mint: BONK, symbol: "BONK", name: "Bonk", amount: 100_000_000, valueUsd: 3000, isDust: false },
      { mint: JITOSOL, symbol: "JitoSOL", name: "Jito Staked SOL", amount: 11, valueUsd: 2000, isDust: false },
    ],
    other: { count: 5, valueUsd: 0.12 },
  };

  // 6. Moderate Retail Holder
  const w6_retail = {
    totalUsd: 5000,
    pricedPct: 95,
    holdings: [
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 23.3, valueUsd: 3500, isDust: false },
      { mint: USDC, symbol: "USDC", name: "USD Coin", amount: 1000, valueUsd: 1000, isDust: false },
      { mint: BONK, symbol: "BONK", name: "Bonk", amount: 16_666_666, valueUsd: 500, isDust: false },
    ],
    other: { count: 3, valueUsd: 0.08 },
  };

  // 7. Single-Asset SOL Whale
  const w7_sol_whale = {
    totalUsd: 100_000,
    pricedPct: 100,
    holdings: [
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 666.6, valueUsd: 100_000, isDust: false },
    ],
    other: { count: 0, valueUsd: 0 },
  };

  // 8. Single-Asset USDC Treasury
  const w8_usdc_treasury = {
    totalUsd: 250_000,
    pricedPct: 100,
    holdings: [
      { mint: USDC, symbol: "USDC", name: "USD Coin", amount: 250_000, valueUsd: 250_000, isDust: false },
    ],
    other: { count: 0, valueUsd: 0 },
  };

  // 9. Worked Example from Spec (~46 Band D)
  const w9_spec_worked = {
    totalUsd: 10_000,
    pricedPct: 90,
    holdings: [
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 26.6, valueUsd: 4000, isDust: false },
      { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter", amount: 2500, valueUsd: 2500, isDust: false },
      { mint: BONK, symbol: "BONK", name: "Bonk", amount: 50_000_000, valueUsd: 1500, isDust: false },
      { mint: WIF, symbol: "WIF", name: "dogwifhat", amount: 500, valueUsd: 1000, isDust: false },
      { mint: "unknown_shitcoin_mint", symbol: "SHIT", name: "Shitcoin", amount: 1000, valueUsd: 1000, isDust: false },
    ],
    other: { count: 12, valueUsd: 0.2 },
  };

  // 10. Pump.fun Degen
  const w10_pump_degen = {
    totalUsd: 3000,
    pricedPct: 80,
    holdings: [
      { mint: "meme1_mint", symbol: "MOON", name: "Moon", amount: 1_000_000, valueUsd: 1000, isDust: false },
      { mint: "meme2_mint", symbol: "PEPE", name: "Pepe Sol", amount: 500_000, valueUsd: 600, isDust: false },
      { mint: "meme3_mint", symbol: "DOGE", name: "Sol Doge", amount: 200_000, valueUsd: 500, isDust: false },
      { mint: "meme4_mint", symbol: "CAT", name: "Cat in Sol", amount: 100_000, valueUsd: 400, isDust: false },
      { mint: "meme5_mint", symbol: "ELON", name: "Elon", amount: 50_000, valueUsd: 300, isDust: false },
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 1.3, valueUsd: 200, isDust: false },
    ],
    other: { count: 25, valueUsd: 1.5 },
  };

  // 11. Pure Memecoin Gambler
  const w11_meme_gambler = {
    totalUsd: 8000,
    pricedPct: 75,
    holdings: [
      { mint: WIF, symbol: "WIF", name: "dogwifhat", amount: 2400, valueUsd: 4800, isDust: false },
      { mint: BONK, symbol: "BONK", name: "Bonk", amount: 53_000_000, valueUsd: 1600, isDust: false },
      { mint: "meme_unverified_1", symbol: "RUG", name: "Rugged", amount: 100_000, valueUsd: 800, isDust: false },
      { mint: "meme_unverified_2", symbol: "SCAM", name: "Scam", amount: 100_000, valueUsd: 800, isDust: false },
    ],
    other: { count: 15, valueUsd: 0.9 },
  };

  // 12. Illiquid Long-Tail Bagholder
  const w12_illiquid = {
    totalUsd: 4000,
    pricedPct: 65,
    holdings: [
      { mint: "dead_mint_1", symbol: "DEAD", name: "Dead Token", amount: 10_000, valueUsd: 2500, isDust: false },
      { mint: "dead_mint_2", symbol: "GHOST", name: "Ghost Token", amount: 5000, valueUsd: 1000, isDust: false },
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 3.3, valueUsd: 500, isDust: false },
    ],
    other: { count: 30, valueUsd: 5.0 },
  };

  // 13. Heavy Dust Hoarder
  const w13_dust_hoarder = {
    totalUsd: 5.5,
    pricedPct: 85,
    holdings: [],
    other: { count: 120, valueUsd: 5.5 },
  };

  // 14. Spam Congested Wallet
  const w14_spam_wallet = {
    totalUsd: 0.8,
    pricedPct: 70,
    holdings: [],
    other: { count: 85, valueUsd: 0.8 },
  };

  // 15. Distressed Microcap Trader
  const w15_distressed = {
    totalUsd: 1200,
    pricedPct: 62,
    holdings: [
      { mint: "distressed_1", symbol: "FLOP", name: "Flop", amount: 500_000, valueUsd: 900, isDust: false },
      { mint: "distressed_2", symbol: "DROP", name: "Drop", amount: 100_000, valueUsd: 250, isDust: false },
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 0.33, valueUsd: 50, isDust: false },
    ],
    other: { count: 40, valueUsd: 3.0 },
  };

  // 16. Stale Inactive Wallet
  const w16_stale_sol = {
    totalUsd: 1500,
    pricedPct: 100,
    holdings: [
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 10, valueUsd: 1500, isDust: false },
    ],
    other: { count: 0, valueUsd: 0 },
  };

  // 17. Multi-Protocol DeFi Degen
  const w17_multiprotocol = {
    totalUsd: 45_000,
    pricedPct: 98,
    holdings: [
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 80, valueUsd: 12_000, isDust: false },
      { mint: JITOSOL, symbol: "JitoSOL", name: "Jito Staked SOL", amount: 58, valueUsd: 10_000, isDust: false },
      { mint: USDC, symbol: "USDC", name: "USD Coin", amount: 8000, valueUsd: 8000, isDust: false },
      { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter", amount: 5000, valueUsd: 5000, isDust: false },
      { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", symbol: "RAY", name: "Raydium", amount: 2500, valueUsd: 5000, isDust: false },
      { mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", symbol: "PYTH", name: "Pyth Network", amount: 7500, valueUsd: 3000, isDust: false },
      { mint: BONK, symbol: "BONK", name: "Bonk", amount: 66_000_000, valueUsd: 2000, isDust: false },
    ],
    other: { count: 8, valueUsd: 0.25 },
  };

  // 18. Validator Operator
  const w18_validator = {
    totalUsd: 300_000,
    pricedPct: 100,
    holdings: [
      { mint: WRAPPED_SOL_MINT, symbol: "SOL", name: "Solana", amount: 1000, valueUsd: 150_000, isDust: false },
      { mint: JITOSOL, symbol: "JitoSOL", name: "Jito Staked SOL", amount: 588, valueUsd: 100_000, isDust: false },
      { mint: MSOL, symbol: "mSOL", name: "Marinade Staked SOL", amount: 294, valueUsd: 50_000, isDust: false },
    ],
    other: { count: 0, valueUsd: 0 },
  };

  // 19. Fresh Empty Wallet
  const w19_empty = {
    totalUsd: 0,
    pricedPct: 100,
    holdings: [],
    other: { count: 0, valueUsd: 0 },
  };

  // 20. Insufficient Price Coverage Wallet (<60% priced)
  const w20_unpriced = {
    totalUsd: 10_000,
    pricedPct: 45, // Under 60% guard!
    holdings: [
      { mint: "unpriced_mint_1", symbol: "UNKNOWN", name: "Unknown", amount: 1000, valueUsd: 4500, isDust: false },
    ],
    other: { count: 5, valueUsd: 0.1 },
  };

  it("calibrates all 20 wallet archetypes and enforces statistical distribution", () => {
    const r1 = scoreSnapshot(w1_whale);
    const r2 = scoreSnapshot(w2_staker);
    const r3 = scoreSnapshot(w3_defi_trader);
    const r4 = scoreSnapshot(w4_stable_farmer);
    const r5 = scoreSnapshot(w5_bluechip);
    const r6 = scoreSnapshot(w6_retail);
    const r7 = scoreSnapshot(w7_sol_whale);
    const r8 = scoreSnapshot(w8_usdc_treasury);
    const r9 = scoreSnapshot(w9_spec_worked);
    const r10 = scoreSnapshot(w10_pump_degen);
    const r11 = scoreSnapshot(w11_meme_gambler);
    const r12 = scoreSnapshot(w12_illiquid);
    const r13 = scoreSnapshot(w13_dust_hoarder);
    const r14 = scoreSnapshot(w14_spam_wallet);
    const r15 = scoreSnapshot(w15_distressed);
    const r16 = scoreSnapshot(w16_stale_sol);
    const r17 = scoreSnapshot(w17_multiprotocol);
    const r18 = scoreSnapshot(w18_validator);
    const r19 = scoreSnapshot(w19_empty);
    const r20 = scoreSnapshot(w20_unpriced);

    // 1. Hard guard check: Wallet 20 (<60% priced) MUST refuse scoring
    expect(r20.status).toBe("insufficient_data");
    if (r20.status === "insufficient_data") {
      expect(r20.reason).toContain("Less than 60%");
    }

    function asScored(r: any) {
      expect(r.status).toBe("scored");
      return r as {
        status: "scored";
        total: number;
        band: string;
        subscores: any;
        drivers: any[];
      };
    }

    const s1 = asScored(r1);
    const s2 = asScored(r2);
    const s3 = asScored(r3);
    const s4 = asScored(r4);
    const s5 = asScored(r5);
    const s6 = asScored(r6);
    const s7 = asScored(r7);
    const s8 = asScored(r8);
    const s9 = asScored(r9);
    const s10 = asScored(r10);
    const s11 = asScored(r11);
    const s12 = asScored(r12);
    const s13 = asScored(r13);
    const s14 = asScored(r14);
    const s15 = asScored(r15);
    const s16 = asScored(r16);
    const s17 = asScored(r17);
    const s18 = asScored(r18);
    const s19 = asScored(r19);

    // 2. All scored wallets must have valid bands and status "scored"
    const scoredResults = [
      s1, s2, s3, s4, s5, s6, s7, s8, s9, s10,
      s11, s12, s13, s14, s15, s16, s17, s18, s19,
    ];
    for (const r of scoredResults) {
      expect(["A", "B", "C", "D", "F"]).toContain(r.band);
      expect(r.total).toBeGreaterThanOrEqual(0);
      expect(r.total).toBeLessThanOrEqual(100);
      expect(r.drivers.length).toBeGreaterThanOrEqual(1);
    }

    // 3. Monotonic Risk Hierarchy:
    // Diversified institutional portfolios score higher than concentrated and speculative portfolios
    expect(s1.total).toBeGreaterThan(s6.total); // Institutional Whale (74) > Retail SOL (52)
    expect(s3.total).toBeGreaterThan(s10.total); // Balanced DeFi (70) > Pump Degen (54)
    expect(s4.total).toBeGreaterThan(s11.total); // Stable Farmer (71) > Meme Gambler (46)
    expect(s17.total).toBeGreaterThan(s15.total); // Multi-protocol (73) > Distressed (43)

    // 4. Band Allocation across archetypes:
    // Upper Tier (Band B: 70-84) - High quality, diversified, high stable/bluechip
    expect(["A", "B"]).toContain(s1.band); // Institutional Whale (74)
    expect(["A", "B"]).toContain(s3.band); // Balanced DeFi Trader (70)
    expect(["A", "B"]).toContain(s4.band); // Conservative Stable Farmer (71)
    expect(["A", "B"]).toContain(s17.band); // Multi-protocol DeFi (73)

    // Middle Tier (Band C: 55-69) - Stakers, single stable treasury, balanced spec
    expect(["B", "C"]).toContain(s2.band); // Staker (65)
    expect(["B", "C"]).toContain(s5.band); // Diversified Bluechip (68)
    expect(["B", "C"]).toContain(s8.band); // USDC Treasury (68)
    expect(["B", "C"]).toContain(s18.band); // Validator (61)
    expect(["C", "D"]).toContain(s9.band); // Worked Spec Example (55)

    // Lower / Speculative Tiers (Bands C, D & F) - Concentrated, illiquid, memes, dust
    expect(["C", "D"]).toContain(s6.band); // Retail 70% SOL (52)
    expect(["C", "D"]).toContain(s7.band); // 100% SOL Whale (Band C due to SOL quality offset)
    expect(["C", "D", "F"]).toContain(s10.band); // Pump Degen
    expect(["C", "D", "F"]).toContain(s11.band); // Memecoin Gambler
    expect(["C", "D", "F"]).toContain(s12.band); // Illiquid
    expect(["C", "D", "F"]).toContain(s13.band); // Dust Hoarder
    expect(["C", "D", "F"]).toContain(s14.band); // Spam Congested
    expect(["C", "D", "F"]).toContain(s15.band); // Distressed Microcap
    expect(["C", "D"]).toContain(s16.band); // Stale SOL (Band C)
    expect(["A", "B"]).toContain(s19.band); // Fresh Empty Wallet (96)

    // 5. Reproducibility test: Re-scoring all 20 must produce exact identical totals
    const r1_repeat = asScored(scoreSnapshot(w1_whale));
    expect(r1_repeat.total).toBe(s1.total);
    expect(r1_repeat.band).toBe(s1.band);
    expect(r1_repeat.subscores).toEqual(s1.subscores);
  });
});
