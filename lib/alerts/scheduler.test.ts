import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  runWatchlistSchedulerCycle,
  CADENCE_MINUTES_FREE,
  CADENCE_MINUTES_PRO,
} from "./scheduler";

vi.mock("@/lib/ingest", () => ({
  ingestWallet: vi.fn(async (address: string) => {
    await prisma.wallet.updateMany({
      where: { address },
      data: { lastIngest: new Date() },
    });
    return {
      address,
      cached: false,
      snapshot: null,
      score: null,
      scoreStatus: "insufficient_data",
    };
  }),
}));

describe("Background Watchlist Scheduler Worker", () => {
  const dummyWallet = "11111111111111111111111111111111";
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
    const result = await runWatchlistSchedulerCycle({ userId: testUserId });

    expect(result).toBeDefined();
    expect(result.dueWalletsCount).toBe(1);
    expect(result.refreshedWalletsCount).toBe(1);
    expect(result.errors).toHaveLength(0);
  });

  it("skips wallets that were refreshed recently", async () => {
    await prisma.wallet.update({
      where: { id: testWalletId },
      data: { lastIngest: new Date() },
    });

    const result = await runWatchlistSchedulerCycle({ userId: testUserId });
    expect(result.dueWalletsCount).toBe(0);
    expect(result.refreshedWalletsCount).toBe(0);
    expect(result.errors).toHaveLength(0);
  });
});
