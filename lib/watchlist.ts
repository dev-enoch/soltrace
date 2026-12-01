import { prisma } from "@/lib/prisma";
import { isValidAddress } from "@/lib/base58";
import { ingestWallet } from "@/lib/ingest";
import { Plan } from "@prisma/client";

export const FREE_WATCHLIST_LIMIT = 3;

export class WatchlistLimitError extends Error {
  code = "PLAN_LIMIT_EXCEEDED";
  constructor(message: string) {
    super(message);
    this.name = "WatchlistLimitError";
  }
}

export interface WatchedWalletItem {
  id: string;
  address: string;
  label: string | null;
  createdAt: string;
  totalUsd: number;
  pricedPct: number;
  score: number | null;
  band: string | null;
  scoreDelta: number | null;
  scoreStatus: "scored" | "insufficient_data" | "pending";
  lastCheckedAt: string | null;
}

/**
 * Returns all watched wallets for a user along with latest score,
 * delta from prior snapshot, and pricing status.
 */
export async function getWatchedWallets(userId: string): Promise<{
  wallets: WatchedWalletItem[];
  plan: Plan;
  limit: number | null;
  count: number;
}> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { plan: true },
  });

  const plan = user?.plan || Plan.FREE;
  const limit = plan === Plan.FREE ? FREE_WATCHLIST_LIMIT : null;

  const watched = await prisma.watchedWallet.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: {
      wallet: {
        include: {
          snapshots: {
            orderBy: { takenAt: "desc" },
            take: 2,
            include: { score: true },
          },
        },
      },
    },
  });

  const items: WatchedWalletItem[] = watched.map((w) => {
    const snapLatest = w.wallet.snapshots[0];
    const snapPrevious = w.wallet.snapshots[1];

    let score: number | null = null;
    let band: string | null = null;
    let scoreDelta: number | null = null;
    let scoreStatus: "scored" | "insufficient_data" | "pending" = "pending";

    if (snapLatest) {
      if (snapLatest.score) {
        score = snapLatest.score.total;
        band = snapLatest.score.band;
        scoreStatus = "scored";

        if (snapPrevious?.score) {
          scoreDelta = score - snapPrevious.score.total;
        }
      } else if (snapLatest.pricedPct < 60) {
        scoreStatus = "insufficient_data";
      }
    }

    return {
      id: w.id,
      address: w.wallet.address,
      label: w.label,
      createdAt: w.createdAt.toISOString(),
      totalUsd: snapLatest ? Number(snapLatest.totalUsd) : 0,
      pricedPct: snapLatest ? snapLatest.pricedPct : 0,
      score,
      band,
      scoreDelta,
      scoreStatus,
      lastCheckedAt: snapLatest ? snapLatest.takenAt.toISOString() : null,
    };
  });

  return {
    wallets: items,
    plan,
    limit,
    count: items.length,
  };
}

/**
 * Adds a wallet to the user's watchlist.
 * Enforces the 3-wallet cap for Free plan, runs immediate on-chain ingest if needed,
 * and creates the WatchedWallet link.
 */
export async function addWalletToWatchlist(
  userId: string,
  rawAddress: string,
  label?: string
): Promise<WatchedWalletItem> {
  const address = rawAddress ? rawAddress.trim() : "";
  if (!isValidAddress(address)) {
    throw new Error(
      "Invalid Solana wallet address. Please provide a valid 32-44 character Base58 address."
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { plan: true },
  });

  if (!user) {
    throw new Error("User account not found.");
  }

  // Enforce Free plan cap (3 wallets)
  if (user.plan === Plan.FREE) {
    const existingCount = await prisma.watchedWallet.count({
      where: { userId },
    });

    if (existingCount >= FREE_WATCHLIST_LIMIT) {
      throw new WatchlistLimitError(
        `Free plan is limited to ${FREE_WATCHLIST_LIMIT} watched wallets. Upgrade to Pro for unlimited watchlists.`
      );
    }
  }

  // Ensure Wallet record exists and has at least one snapshot
  let wallet = await prisma.wallet.findUnique({
    where: { address },
    include: {
      snapshots: {
        orderBy: { takenAt: "desc" },
        take: 1,
        include: { score: true },
      },
    },
  });

  if (!wallet || wallet.snapshots.length === 0) {
    await ingestWallet(address);
    wallet = await prisma.wallet.findUnique({
      where: { address },
      include: {
        snapshots: {
          orderBy: { takenAt: "desc" },
          take: 1,
          include: { score: true },
        },
      },
    });
  }

  if (!wallet) {
    throw new Error("Failed to ingest wallet portfolio.");
  }

  // Create WatchedWallet entry (or update label if already watched)
  const watched = await prisma.watchedWallet.upsert({
    where: {
      userId_walletId: {
        userId,
        walletId: wallet.id,
      },
    },
    create: {
      userId,
      walletId: wallet.id,
      label: label?.trim() || null,
    },
    update: {
      label: label?.trim() || undefined,
    },
  });

  const snap = wallet.snapshots[0];
  const score = snap?.score?.total ?? null;
  const band = snap?.score?.band ?? null;

  return {
    id: watched.id,
    address: wallet.address,
    label: watched.label,
    createdAt: watched.createdAt.toISOString(),
    totalUsd: snap ? Number(snap.totalUsd) : 0,
    pricedPct: snap ? snap.pricedPct : 0,
    score,
    band,
    scoreDelta: 0,
    scoreStatus: score !== null ? "scored" : snap && snap.pricedPct < 60 ? "insufficient_data" : "pending",
    lastCheckedAt: snap ? snap.takenAt.toISOString() : null,
  };
}

/**
 * Removes a wallet from user's watchlist by WatchedWallet ID or address.
 */
export async function removeWalletFromWatchlist(
  userId: string,
  targetIdOrAddress: string
): Promise<boolean> {
  const trimmed = targetIdOrAddress.trim();

  // Try deleting by WatchedWallet id
  const deleteById = await prisma.watchedWallet.deleteMany({
    where: {
      id: trimmed,
      userId,
    },
  });

  if (deleteById.count > 0) return true;

  // Try deleting by wallet address
  const wallet = await prisma.wallet.findUnique({
    where: { address: trimmed },
    select: { id: true },
  });

  if (wallet) {
    const deleteByAddr = await prisma.watchedWallet.deleteMany({
      where: {
        walletId: wallet.id,
        userId,
      },
    });
    return deleteByAddr.count > 0;
  }

  return false;
}
