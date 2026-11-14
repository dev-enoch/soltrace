import { describe, it, expect } from "vitest";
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
} from "./factors";

describe("Score Factors (v1.0.0)", () => {
  describe("Concentration (C1 - C4)", () => {
    it("C1: scores 100 at <=10%, 0 at >=80%, linear between", () => {
      expect(computeC1(10)).toBe(100);
      expect(computeC1(5)).toBe(100);
      expect(computeC1(80)).toBe(0);
      expect(computeC1(95)).toBe(0);
      // Worked example: 62% -> 100 - (62-10)/70 * 100 = 25.714...
      expect(computeC1(62)).toBeCloseTo(25.71, 1);
    });

    it("C2: scores 100 at <=35%, 0 at >=95%, linear between", () => {
      expect(computeC2(35)).toBe(100);
      expect(computeC2(20)).toBe(100);
      expect(computeC2(95)).toBe(0);
      expect(computeC2(100)).toBe(0);
      // Worked example: 92% -> 100 - (92-35)/60 * 100 = 5.0
      expect(computeC2(92)).toBeCloseTo(5.0, 1);
    });

    it("C3: scores 100 at HHI <=0.05, 0 at >=0.50", () => {
      expect(computeC3(0.04)).toBe(100);
      expect(computeC3(0.5)).toBe(0);
      expect(computeC3(0.6)).toBe(0);
      // HHI 0.44 -> 100 - (0.44 - 0.05)/0.45 * 100 = 13.33...
      expect(computeC3(0.44)).toBeCloseTo(13.33, 1);
    });

    it("C4: scores 100 at >=40% stable floor, 0 at 0%", () => {
      expect(computeC4(40)).toBe(100);
      expect(computeC4(55)).toBe(100);
      expect(computeC4(0)).toBe(0);
      expect(computeC4(30)).toBe(75);
    });

    it("computes concentration weighted subscore correctly", () => {
      const conc = computeConcentration(25.71, 5.0, 13.33, 75.0);
      // 0.35*25.71 + 0.30*5 + 0.20*13.33 + 0.15*75 = 9.0 + 1.5 + 2.66 + 11.25 = 24.4
      expect(conc).toBeCloseTo(24.4, 0);
    });
  });

  describe("Liquidity (L1 - L3)", () => {
    it("L1: scores 100 at >=20x coverage, 0 at <1x", () => {
      expect(computeL1(25)).toBe(100);
      expect(computeL1(0.5)).toBe(0);
      expect(computeL1(1)).toBe(0);
      // 3x coverage -> (3 - 1)/19 * 100 = 10.5
      expect(computeL1(20)).toBe(100);
    });

    it("L2: scores 100 at 0% unknown, 0 at >=50%", () => {
      expect(computeL2(0)).toBe(100);
      expect(computeL2(50)).toBe(0);
      expect(computeL2(10)).toBe(80);
    });

    it("L3: caps dust drag penalty at 15 points", () => {
      expect(computeL3(0)).toBe(100);
      expect(computeL3(0.2)).toBeCloseTo(99.4, 1);
      expect(computeL3(10)).toBe(85); // Capped at 15 penalty
    });

    it("computes liquidity weighted subscore correctly", () => {
      const liq = computeLiquidity(60, 85, 90);
      // 0.55*60 + 0.35*85 + 0.10*90 = 33 + 29.75 + 9 = 71.75
      expect(liq).toBe(71.75);
    });
  });

  describe("Composition (M1 - M4)", () => {
    it("M1: scores 100 at <=5% memecoins, 0 at >=60%", () => {
      expect(computeM1(5)).toBe(100);
      expect(computeM1(60)).toBe(0);
      expect(computeM1(62)).toBe(0);
    });

    it("M2: scores 100 at <=10% long-tail, 0 at >=70%", () => {
      expect(computeM2(10)).toBe(100);
      expect(computeM2(70)).toBe(0);
    });

    it("M3: scores 100 at <=10% spam ratio, 0 at >=80%", () => {
      expect(computeM3(10)).toBe(100);
      expect(computeM3(80)).toBe(0);
      expect(computeM3(99)).toBe(0);
    });

    it("M4: scores 100 in 20-60% band, falls outside", () => {
      expect(computeM4(30)).toBe(100);
      expect(computeM4(9)).toBe(45); // 9/20 * 100 = 45
      expect(computeM4(100)).toBe(0); // 100 - (100-60)/40 * 100 = 0
    });

    it("computes composition subscore correctly", () => {
      const comp = computeComposition(0, 0, 0, 45);
      // 0.35*0 + 0.30*0 + 0.20*0 + 0.15*45 = 6.75
      expect(comp).toBe(6.75);
    });
  });

  describe("Quality (Q1 - Q4)", () => {
    it("Q1: priced share is linear", () => {
      expect(computeQ1(98)).toBe(98);
      expect(computeQ1(100)).toBe(100);
      expect(computeQ1(0)).toBe(0);
    });

    it("Q2: scores 100 at >=90% verified programs", () => {
      expect(computeQ2(95)).toBe(100);
      expect(computeQ2(90)).toBe(100);
      expect(computeQ2(45)).toBe(50);
    });

    it("Q3: log-scales holder breadth between 100 and 10,000", () => {
      expect(computeQ3(10_000)).toBe(100);
      expect(computeQ3(50)).toBe(0);
      expect(computeQ3(1000)).toBeCloseTo(50, 1);
    });

    it("Q4: scores 100 at >=180 days, 0 at <7 days", () => {
      expect(computeQ4(180)).toBe(100);
      expect(computeQ4(6)).toBe(0);
      expect(computeQ4(30)).toBeCloseTo(13.29, 1);
    });
  });

  describe("Stability (S1 - S3)", () => {
    it("returns neutral 60 for new wallets without history", () => {
      expect(computeS1(null)).toBe(60);
      expect(computeS2(null)).toBe(60);
      expect(computeS3(null)).toBe(60);
      expect(computeStability(60, 60, 60)).toBe(60);
    });

    it("computes active stability factors when history exists", () => {
      expect(computeS1(4)).toBe(100); // std dev < 5 -> 100
      expect(computeS1(40)).toBe(0); // std dev > 35 -> 0
      expect(computeS2(15)).toBe(100); // turnover < 20% -> 100
      expect(computeS3(0)).toBe(100); // 0 drift -> 100
    });
  });
});
