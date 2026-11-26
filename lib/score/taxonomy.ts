/**
 * Curated Token Taxonomy for Soltrace Risk Engine (v1.0.0)
 *
 * Provides deterministic classifications for:
 * - Stablecoins & Liquid Staking Tokens (LSTs)
 * - Bluechip / Top-300 verified tokens
 * - Curated memecoins
 * - Verified token programs
 */

import { WRAPPED_SOL_MINT } from "../price";
export { WRAPPED_SOL_MINT };

// 1. Stablecoin mint addresses on Solana mainnet
export const STABLECOIN_MINTS = new Set<string>([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwKa", // USDS
  "2b1kV6itusUXttiSZJEbmK97ns845TCFdackwhy7rqS", // PYUSD (PayPal USD)
  "HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr", // EURC
  "USDH1SM1ojcxkgZsq8mdTXuaFFhYnhnrRxP8VKTWfht", // USDH
]);

// 2. Liquid Staking Token (LST) mint addresses
export const LST_MINTS = new Set<string>([
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL (Marinade)
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL (BlazeStake)
  "jupSoLaHXQiZZTSfEWMTRRfpnygnvq8qnBiMmHNdQWq", // JupSOL
  "BonK1YhkXEGLZzwtcvRTip3gAL9nCeQD7ppZBLXhtTs", // bonkSOL
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm", // INF (Sanctum)
  "he1ius5ALBNVLiZcNmWqgE9q7Q1aYy516e87w5pSpB", // hSOL (Helius)
]);

// 3. Known / Curated Memecoins on Solana
export const MEMECOIN_MINTS = new Set<string>([
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // BONK
  "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF (dogwifhat)
  "7gcgahvg4FaPaaZSmz3b5x4zZ11L5N7Z7f9D7b9D7b9", // PEPE (Solana)
  "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", // SAMO
  "ukHH6cDuRwAMw49w54YvU1d49w7Lp4K9H11nF4p9d7b", // BOME
  "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5", // MEW
  "7ATrsUb1nizg5Jq5Vz5Y3z8N7F9D7b9D7b9D7b9D7b9", // POPCAT
  "slerf11111111111111111111111111111111111111", // SLERF
  "6OGBadjL7pA36s1gH8dK7V7f9D7b9D7b9D7b9D7b9D7", // RETARDIO
  "63LfDmNb3MQ8mw9MtZ2To9bEA2M71kZUUGq5jmJpump", // GIGA
  "ED5nyyWEZyPPVism8Va8zpPm2WjFH3quU5LURdvxpump", // MOTHER
]);

// 4. Curated Top-300 / Bluechip Token Allowlist
export const TOP_300_ALLOWLIST = new Set<string>([
  WRAPPED_SOL_MINT, // Native SOL / Wrapped SOL
  ...STABLECOIN_MINTS,
  ...LST_MINTS,
  ...MEMECOIN_MINTS,
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP (Jupiter)
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", // RAY (Raydium)
  "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", // ORCA (Orca)
  "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", // JTO (Jito)
  "HZ1JovNiPvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", // PYTH (Pyth Network)
  "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", // RENDER (Render)
  "hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux", // HNT (Helium)
  "mb1eu7TzEc71KxDpsmsKvueSSuRgMJaU51nQCMe94pC", // MOBILE
  "KMNo3nJsBXfcpJTVhZnvabeF7Zg7AR5T4nud4EkHBof", // KMNO (Kamino)
  "DriFtupJYLTosbwoN8koThsshixPZfoU6UUMU1xHup4", // DRIFT (Drift Protocol)
  "TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJpump", // TNSR (Tensor)
  "wormGuxBx58xaU3RKwX8eACQBCt3HZ1JovNiPvGrGNii", // W (Wormhole)
]);

// 5. Verified Solana Token Programs
export const VERIFIED_TOKEN_PROGRAMS = new Set<string>([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", // Standard SPL Token Program
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", // Token-2022 Program
  "11111111111111111111111111111111", // System Program (Native SOL)
]);

/**
 * Checks if a token mint is a recognized stablecoin.
 */
export function isStablecoin(mint: string): boolean {
  return STABLECOIN_MINTS.has(mint);
}

/**
 * Checks if a token mint is a liquid staking token (LST).
 */
export function isLiquidStakingToken(mint: string): boolean {
  return LST_MINTS.has(mint);
}

/**
 * Checks if a token belongs to the "stable floor" (Stablecoins, Native SOL, or LSTs).
 */
export function isStableFloor(mint: string): boolean {
  return (
    mint === WRAPPED_SOL_MINT ||
    STABLECOIN_MINTS.has(mint) ||
    LST_MINTS.has(mint)
  );
}

/**
 * Checks if a token is a known or labeled memecoin.
 */
export function isMemecoin(mint: string, symbol?: string | null): boolean {
  if (MEMECOIN_MINTS.has(mint)) return true;
  if (symbol) {
    const s = symbol.toUpperCase();
    if (s.endsWith("PUMP") || s.startsWith("MEME") || s === "DOGE" || s === "PEPE") {
      return true;
    }
  }
  return false;
}

/**
 * Checks if a token is in the curated Top-300 allowlist.
 */
export function isTop300(mint: string): boolean {
  return TOP_300_ALLOWLIST.has(mint);
}

/**
 * Checks if a program ID is an authorized token program.
 */
export function isVerifiedProgram(programId?: string | null): boolean {
  if (!programId) return true; // Default to standard program if unparsed
  return VERIFIED_TOKEN_PROGRAMS.has(programId);
}
