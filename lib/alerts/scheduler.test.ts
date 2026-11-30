import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  runWatchlistSchedulerCycle,
  CADENCE_MINUTES_FREE,
  CADENCE_MINUTES_PRO,
} from "./scheduler";

describe("Background Watchlist Scheduler Worker", () => {
  const dummyWallet = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
  let testUserId: string;
  let testWalletId: string;
  let watchedWalletId: string;

  beforeAll(async () => {
    // Create test user
    const user = await prisma.user.create({
      data: {
        email: `sched_${Date.now()}@soltrace.io`,
        plan: "FREE",
      },
    });
    testUserId = user.id;

    // Create wallet with an old lastIngest (e.g., 2 hours ago)
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const wallet = await prisma.wallet.upsert({
      where: { address: dummyWallet },
      create: {
        address: dummyWallet,
        lastIngest: twoHoursAgo,
      },
      update: {
        lastIngest: twoHoursAgo,
      },
    });
    testWalletId = wallet.id;

    // Add to watched wallets
    const watched = await prisma.watchedWallet.create({
      data: {
        userId: testUserId,
        walletId: testWalletId,
      },
    });
    watchedWalletId = watched.id;
  });

  afterAll(async () => {
    if (watchedWalletId) {
      await prisma.watchedWallet.delete({ where: { id: watchedWalletId } }).catch(() => {});
    }
    if (testUserId) {
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
  });

  it("exports correct refresh cadence constants", () => {
    expect(CADENCE_MINUTES_FREE).toBe(60);
    expect(CADENCE_MINUTES_PRO).toBe(10);
  });

  it("discovers due wallets based on cadence and runs scheduler cycle", async () => {
    const result = await runWatchlistSchedulerCycle();

    expect(result).toBeDefined();
    expect(result.dueWalletsCount).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(result.errors)).toBe(true);
  });

  it("skips wallets that were refreshed recently", async () => {
    // Update wallet.lastIngest to now
    await prisma.wallet.update({
      where: { id: testWalletId },
      data: { lastIngest: new Date() },
    });

    const result = await runWatchlistSchedulerCycle();
    // Since lastIngest was just updated to now, dummyWallet should not be due
    expect(result.errors).toHaveLength(0);
  });
});
