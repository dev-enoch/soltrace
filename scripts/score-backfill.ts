/**
 * Backfill script for scoring historical snapshots.
 * Ensures all snapshots in Neon Postgres have associated Score rows.
 */

import { prisma } from "../lib/prisma";
import { scoreSnapshot } from "../lib/score/v1";
import { Prisma } from "@prisma/client";

async function backfillScores() {
  console.log("[backfill] Querying unscored snapshots...");

  const unscoredSnapshots = await prisma.snapshot.findMany({
    where: { score: null },
    include: {
      holdings: true,
    },
    take: 500,
  });

  console.log(`[backfill] Found ${unscoredSnapshots.length} unscored snapshots.`);

  let scoredCount = 0;
  for (const snap of unscoredSnapshots) {
    const holdingsInput = snap.holdings.map((h) => ({
      mint: h.mint,
      symbol: h.symbol,
      name: h.name,
      amount: Number(h.amount),
      valueUsd: h.valueUsd !== null ? Number(h.valueUsd) : null,
      isDust: h.isDust,
      poolLiquidityUsd: h.liquidityUsd !== null ? Number(h.liquidityUsd) : null,
    }));

    const scoreResult = scoreSnapshot({
      totalUsd: Number(snap.totalUsd),
      pricedPct: snap.pricedPct,
      holdings: holdingsInput,
    });

    if (scoreResult.status === "scored") {
      await prisma.score.upsert({
        where: { snapshotId: snap.id },
        create: {
          snapshotId: snap.id,
          scoreVersion: scoreResult.scoreVersion,
          total: scoreResult.total,
          band: scoreResult.band,
          concentration: Math.round(scoreResult.subscores.concentration),
          liquidity: Math.round(scoreResult.subscores.liquidity),
          composition: Math.round(scoreResult.subscores.composition),
          quality: Math.round(scoreResult.subscores.quality),
          stability: Math.round(scoreResult.subscores.stability),
          drivers: scoreResult.drivers as unknown as Prisma.InputJsonValue,
        },
        update: {},
      });
      scoredCount++;
    }
  }

  console.log(`[backfill] Successfully backfilled scores for ${scoredCount} snapshots.`);
}

backfillScores()
  .catch((err) => {
    console.error("[backfill] Error during score backfill:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
