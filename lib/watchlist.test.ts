import { describe, it, expect, afterAll, beforeAll, beforeEach } from "vitest";
import {
  getWatchedWallets,
  addWalletToWatchlist,
  removeWalletFromWatchlist,
  WatchlistLimitError,
  FREE_WATCHLIST_LIMIT,
} from "./watchlist";
import { prisma } from "./prisma";
import { Plan } from "@prisma/client";

describe("Stage 4 Watchlist & Pro Limits", () => {
  const testAddresses = [
    "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
    "So11111111111111111111111111111111111111112",
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  ];

  let freeUserId = "";
  let proUserId = "";

  beforeAll(async () => {
    // 1. Seed wallets with snapshots and scores
    for (const address of testAddresses) {
      const wallet = await prisma.wallet.upsert({
        where: { address },
        create: { address },
        update: {},
      });

      const snapCount = await prisma.snapshot.count({
        where: { walletId: wallet.id },
      });

      if (snapCount === 0) {
        const snap = await prisma.snapshot.create({
          data: {
            walletId: wallet.id,
            slot: BigInt(348920112),
            totalUsd: 15000,
            pricedPct: 95,
          },
        });

        await prisma.score.create({
          data: {
            snapshotId: snap.id,
            scoreVersion: "1.0.0",
            total: 75,
            band: "B",
            concentration: 70,
            liquidity: 80,
            composition: 75,
            quality: 75,
            stability: 70,
            drivers: [],
          },
        });
      }
    }

    // 2. Create dedicated persistent test users for this suite
    const freeUser = await prisma.user.create({
      data: {
        email: `watchtest_free_${Date.now()}@example.com`,
        plan: Plan.FREE,
      },
    });
    freeUserId = freeUser.id;

    const proUser = await prisma.user.create({
      data: {
        email: `watchtest_pro_${Date.now()}@example.com`,
        plan: Plan.PRO,
      },
    });
    proUserId = proUser.id;
  });

  beforeEach(async () => {
    // Reset watchlists for test users between tests to guarantee clean state
    if (freeUserId && proUserId) {
      await prisma.watchedWallet.deleteMany({
        where: {
          userId: { in: [freeUserId, proUserId] },
        },
      });
    }
  });

  afterAll(async () => {
    try {
      if (freeUserId && proUserId) {
        await prisma.watchedWallet.deleteMany({
          where: {
            userId: { in: [freeUserId, proUserId] },
          },
        });
        await prisma.user.deleteMany({
          where: {
            id: { in: [freeUserId, proUserId] },
          },
        });
      }
    } catch {
      // Ignore cleanup error
    }
  });

  it("rejects invalid Base58 Solana addresses", async () => {
    await expect(
      addWalletToWatchlist(freeUserId, "invalid-sol-address")
    ).rejects.toThrow("Invalid Solana wallet address");
  });

  it("enforces the 3-wallet ceiling for FREE plan users", async () => {
    // Add 1st wallet
    const w1 = await addWalletToWatchlist(freeUserId, testAddresses[0], "Main Treasury");
    expect(w1.address).toBe(testAddresses[0]);
    expect(w1.label).toBe("Main Treasury");
    expect(w1.score).toBe(75);
    expect(w1.band).toBe("B");

    // Add 2nd wallet
    await addWalletToWatchlist(freeUserId, testAddresses[1], "Staking Vault");

    // Add 3rd wallet (reaches Free limit)
    await addWalletToWatchlist(freeUserId, testAddresses[2], "DEX Pool");

    const listRes = await getWatchedWallets(freeUserId);
    expect(listRes.count).toBe(3);
    expect(listRes.limit).toBe(FREE_WATCHLIST_LIMIT);

    // Attempting 4th wallet must throw WatchlistLimitError
    await expect(
      addWalletToWatchlist(freeUserId, testAddresses[3], "Over limit")
    ).rejects.toThrow(WatchlistLimitError);
  });

  it("allows PRO plan users to exceed the free ceiling", async () => {
    // Pro user adds 4 wallets without restriction
    await addWalletToWatchlist(proUserId, testAddresses[0]);
    await addWalletToWatchlist(proUserId, testAddresses[1]);
    await addWalletToWatchlist(proUserId, testAddresses[2]);
    const w4 = await addWalletToWatchlist(proUserId, testAddresses[3]);

    expect(w4.address).toBe(testAddresses[3]);

    const proList = await getWatchedWallets(proUserId);
    expect(proList.count).toBe(4);
    expect(proList.limit).toBeNull(); // Unlimited for Pro
  });

  it("removes a wallet from watchlist by address and by ID", async () => {
    const item = await addWalletToWatchlist(freeUserId, testAddresses[0]);

    // Remove by ID
    const removedById = await removeWalletFromWatchlist(freeUserId, item.id);
    expect(removedById).toBe(true);

    const checkList = await getWatchedWallets(freeUserId);
    expect(checkList.count).toBe(0);

    // Re-add and remove by address
    await addWalletToWatchlist(freeUserId, testAddresses[0]);
    const removedByAddr = await removeWalletFromWatchlist(
      freeUserId,
      testAddresses[0]
    );
    expect(removedByAddr).toBe(true);
  });
});
