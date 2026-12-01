import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ingestWallet } from "@/lib/ingest";
import {
  evaluateAlertRules,
  AlertRuleInput,
  WalletSnapshotInput,
} from "./evaluator";
import { enqueueAlertDelivery } from "./delivery";
import { logger } from "@/lib/logger";

export const CADENCE_MINUTES_FREE = 60;
export const CADENCE_MINUTES_PRO = 10;

export interface SchedulerCycleResult {
  dueWalletsCount: number;
  refreshedWalletsCount: number;
  evaluatedRulesCount: number;
  triggeredAlertsCount: number;
  enqueuedDeliveriesCount: number;
  errors: Array<{ address: string; error: string }>;
}

/**
 * Runs one complete cycle of the watchlist refresh scheduler:
 * 1. Discovers watched wallets due for on-chain ingest refresh (60m Free, 10m Pro).
 * 2. Ingests fresh portfolio snapshot for each due wallet.
 * 3. Evaluates active alert rules for users watching the refreshed wallet.
 * 4. Deduplicates and enqueues triggered notifications via BullMQ.
 */
export async function runWatchlistSchedulerCycle(options?: {
  now?: Date;
  forceAll?: boolean;
  userId?: string;
}): Promise<SchedulerCycleResult> {
  const now = options?.now ?? new Date();
  const errors: Array<{ address: string; error: string }> = [];

  let refreshedCount = 0;
  let evaluatedRulesCount = 0;
  let triggeredAlertsCount = 0;
  let enqueuedDeliveriesCount = 0;

  // 1. Group watched wallets by walletId to determine effective cadence
  const watchedWallets = await prisma.watchedWallet.findMany({
    where: options?.userId ? { userId: options.userId } : undefined,
    include: {
      user: {
        select: {
          id: true,
          email: true,
          telegramChatId: true,
          plan: true,
          unsubscribed: true,
          unsubscribeToken: true,
          quietHoursStart: true,
          quietHoursEnd: true,
        },
      },
      wallet: {
        select: {
          id: true,
          address: true,
          lastIngest: true,
        },
      },
    },
  });

  if (!watchedWallets.length) {
    return {
      dueWalletsCount: 0,
      refreshedWalletsCount: 0,
      evaluatedRulesCount: 0,
      triggeredAlertsCount: 0,
      enqueuedDeliveriesCount: 0,
      errors: [],
    };
  }

  // Map walletId -> { wallet, watchers: User[] }
  const walletMap = new Map<
    string,
    {
      wallet: { id: string; address: string; lastIngest: Date | null };
      watchers: Array<typeof watchedWallets[0]["user"]>;
    }
  >();

  for (const item of watchedWallets) {
    const existing = walletMap.get(item.wallet.id);
    if (existing) {
      existing.watchers.push(item.user);
    } else {
      walletMap.set(item.wallet.id, {
        wallet: item.wallet,
        watchers: [item.user],
      });
    }
  }

  const dueWallets: Array<{
    wallet: { id: string; address: string; lastIngest: Date | null };
    watchers: Array<typeof watchedWallets[0]["user"]>;
  }> = [];

  for (const entry of walletMap.values()) {
    if (options?.forceAll) {
      dueWallets.push(entry);
      continue;
    }

    // Pro cadence (10m) if any watcher is PRO, else Free cadence (60m)
    const hasProWatcher = entry.watchers.some((w) => w.plan === "PRO" || w.plan === "TEAM");
    const cadenceMinutes = hasProWatcher ? CADENCE_MINUTES_PRO : CADENCE_MINUTES_FREE;
    const cutoffTime = new Date(now.getTime() - cadenceMinutes * 60 * 1000);

    if (!entry.wallet.lastIngest || entry.wallet.lastIngest < cutoffTime) {
      dueWallets.push(entry);
    }
  }

  logger.info(
    `[scheduler] Cycle started: ${dueWallets.length} of ${walletMap.size} watched wallets due for refresh.`
  );

  // 2. Process each due wallet
  for (const item of dueWallets) {
    const { wallet, watchers } = item;

    try {
      // Ingest latest state
      await ingestWallet(wallet.address, { force: true });
      refreshedCount++;

      // Fetch the two latest snapshots to compare currSnapshot against prevSnapshot
      const snapshots = await prisma.snapshot.findMany({
        where: { walletId: wallet.id },
        orderBy: { takenAt: "desc" },
        take: 2,
        include: {
          score: true,
          holdings: true,
        },
      });

      if (!snapshots.length) continue;

      const currDb = snapshots[0];
      const prevDb = snapshots[1] || null;

      // Transform DB records into evaluator inputs
      const currSnapshot: WalletSnapshotInput = {
        id: currDb.id,
        walletAddress: wallet.address,
        takenAt: currDb.takenAt,
        totalUsd: Number(currDb.totalUsd),
        score: currDb.score
          ? {
              total: currDb.score.total,
              band: currDb.score.band,
              concentration: currDb.score.concentration,
              liquidity: currDb.score.liquidity,
              composition: currDb.score.composition,
              quality: currDb.score.quality,
              stability: currDb.score.stability,
            }
          : null,
        holdings: currDb.holdings.map((h) => ({
          mint: h.mint,
          symbol: h.symbol,
          amount: Number(h.amount),
          priceUsd: h.priceUsd ? Number(h.priceUsd) : null,
          valueUsd: h.valueUsd ? Number(h.valueUsd) : null,
          isDust: h.isDust,
          liquidityUsd: h.liquidityUsd ? Number(h.liquidityUsd) : null,
        })),
      };

      const prevSnapshot: WalletSnapshotInput | null = prevDb
        ? {
            id: prevDb.id,
            walletAddress: wallet.address,
            takenAt: prevDb.takenAt,
            totalUsd: Number(prevDb.totalUsd),
            score: prevDb.score
              ? {
                  total: prevDb.score.total,
                  band: prevDb.score.band,
                  concentration: prevDb.score.concentration,
                  liquidity: prevDb.score.liquidity,
                  composition: prevDb.score.composition,
                  quality: prevDb.score.quality,
                  stability: prevDb.score.stability,
                }
              : null,
            holdings: prevDb.holdings.map((h) => ({
              mint: h.mint,
              symbol: h.symbol,
              amount: Number(h.amount),
              priceUsd: h.priceUsd ? Number(h.priceUsd) : null,
              valueUsd: h.valueUsd ? Number(h.valueUsd) : null,
              isDust: h.isDust,
              liquidityUsd: h.liquidityUsd ? Number(h.liquidityUsd) : null,
            })),
          }
        : null;

      // 3. Evaluate alert rules for each watching user
      for (const watcher of watchers) {
        if (watcher.unsubscribed) continue;

        const rules = await prisma.alertRule.findMany({
          where: {
            userId: watcher.id,
            walletId: wallet.id,
            active: true,
          },
        });

        if (!rules.length) continue;

        evaluatedRulesCount += rules.length;

        const ruleInputs: AlertRuleInput[] = rules.map((r) => ({
          id: r.id,
          userId: r.userId,
          walletId: r.walletId,
          kind: r.kind,
          threshold: r.threshold,
          channel: r.channel,
          active: r.active,
          cooldownHours: r.cooldownHours,
          lastFired: r.lastFired,
          lastBaseline: r.lastBaseline,
        }));

        const evaluation = evaluateAlertRules({
          rules: ruleInputs,
          currSnapshot,
          prevSnapshot,
          now,
          userContext: {
            quietHoursStart: watcher.quietHoursStart,
            quietHoursEnd: watcher.quietHoursEnd,
            unsubscribed: watcher.unsubscribed,
          },
        });

        for (const alert of evaluation.triggeredAlerts) {
          triggeredAlertsCount++;

          // Upsert AlertEvent with deterministic dedupeKey
          let event = await prisma.alertEvent.findUnique({
            where: { dedupeKey: alert.dedupeKey },
          });

          if (!event) {
            event = await prisma.alertEvent.create({
              data: {
                ruleId: alert.ruleId,
                dedupeKey: alert.dedupeKey,
                status: "queued",
                payload: {
                  title: alert.title,
                  message: alert.message,
                  factor: alert.factor,
                  severity: alert.severity,
                  metadata: alert.metadata as Prisma.InputJsonValue,
                },
              },
            });
          }

          // If alert is suppressed by quiet hours and not critical, don't deliver immediately
          if (alert.inQuietHours && alert.severity !== "critical") {
            logger.info(
              `[scheduler] Alert ${alert.dedupeKey} suppressed by quiet hours for user ${watcher.id}`
            );
            continue;
          }

          // Determine recipient address/chatId
          const recipient =
            alert.channel === "EMAIL" ? watcher.email : watcher.telegramChatId;

          if (recipient) {
            await enqueueAlertDelivery({
              alertEventId: event.id,
              ruleId: alert.ruleId,
              userId: watcher.id,
              channel: alert.channel,
              recipient,
              alert,
              unsubscribeToken: watcher.unsubscribeToken,
            });
            enqueuedDeliveriesCount++;
          }
        }
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Ingest/eval error";
      logger.error(`[scheduler] Failed refresh cycle for ${wallet.address}:`, err);
      errors.push({ address: wallet.address, error: errorMsg });
    }
  }

  logger.info(
    `[scheduler] Cycle complete. Refreshed: ${refreshedCount}, Evaluated Rules: ${evaluatedRulesCount}, Triggered: ${triggeredAlertsCount}, Enqueued Deliveries: ${enqueuedDeliveriesCount}.`
  );

  return {
    dueWalletsCount: dueWallets.length,
    refreshedWalletsCount: refreshedCount,
    evaluatedRulesCount,
    triggeredAlertsCount,
    enqueuedDeliveriesCount,
    errors,
  };
}
