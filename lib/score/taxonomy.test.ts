import { describe, it, expect } from "vitest";
import {
  isStablecoin,
  isLiquidStakingToken,
  isStableFloor,
  isMemecoin,
  isTop300,
  isVerifiedProgram,
  STABLECOIN_MINTS,
  LST_MINTS,
  MEMECOIN_MINTS,
} from "./taxonomy";
import { WRAPPED_SOL_MINT } from "../price";

describe("Token Taxonomy", () => {
  it("correctly identifies stablecoins", () => {
    const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    expect(isStablecoin(usdc)).toBe(true);
    expect(isStableFloor(usdc)).toBe(true);
    expect(isStablecoin("unknown_mint")).toBe(false);
  });

  it("correctly identifies Liquid Staking Tokens (LSTs)", () => {
    const jitoSol = "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn";
    expect(isLiquidStakingToken(jitoSol)).toBe(true);
    expect(isStableFloor(jitoSol)).toBe(true);
  });

  it("correctly identifies Native SOL as part of stable floor", () => {
    expect(isStableFloor(WRAPPED_SOL_MINT)).toBe(true);
  });

  it("correctly identifies memecoins", () => {
    const bonk = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
    expect(isMemecoin(bonk)).toBe(true);
    expect(isMemecoin("random_mint", "TESTPUMP")).toBe(true);
    expect(isMemecoin("random_mint", "BTC")).toBe(false);
  });

  it("correctly identifies verified token programs", () => {
    expect(
      isVerifiedProgram("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")
    ).toBe(true);
    expect(
      isVerifiedProgram("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb")
    ).toBe(true);
    expect(isVerifiedProgram("MaliciousProgram11111111111111111111111")).toBe(
      false
    );
  });
});
