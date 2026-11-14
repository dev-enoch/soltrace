import { NextResponse } from "next/server";
import { isValidAddress } from "@/lib/base58";
import { prisma } from "@/lib/prisma";
import { ingestWallet } from "@/lib/ingest";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ address: string }> }
) {
  const { address } = await params;
  const trimmed = address ? decodeURIComponent(address).trim() : "";

  if (!isValidAddress(trimmed)) {
    return NextResponse.json(
      {
        error:
          "Invalid Solana wallet address. Address must be a valid 32-44 character Base58 public key.",
      },
      { status: 400 }
    );
  }

  try {
    // 1. Fetch wallet with historical scored snapshots (up to 30)
    let wallet = await prisma.wallet.findUnique({
      where: { address: trimmed },
      include: {
        snapshots: {
          orderBy: { takenAt: "desc" },
          take: 30,
          include: { score: true },
        },
      },
    });

    // If no recent snapshot with score, ingest the wallet
    if (!wallet || wallet.snapshots.length === 0 || !wallet.snapshots[0].score) {
      await ingestWallet(trimmed);
      wallet = await prisma.wallet.findUnique({
        where: { address: trimmed },
        include: {
          snapshots: {
            orderBy: { takenAt: "desc" },
            take: 30,
            include: { score: true },
          },
        },
      });
    }

    const latestSnapshot = wallet?.snapshots[0];
    const latestScore = latestSnapshot?.score;

    if (!latestScore) {
      return NextResponse.json({
        address: trimmed,
        score: null,
        scoreStatus: "insufficient_data",
        message: "Wallet has insufficient priced data to compute deterministic score.",
        history: [],
      });
    }

    // Build 30-day history array
    const history = (wallet?.snapshots ?? [])
      .filter((s) => s.score !== null)
      .map((s) => ({
        snapshotId: s.id,
        takenAt: s.takenAt.toISOString(),
        score: s.score!.total,
        band: s.score!.band,
      }))
      .reverse();

    return NextResponse.json({
      address: trimmed,
      score: {
        scoreVersion: latestScore.scoreVersion,
        total: latestScore.total,
        band: latestScore.band,
        subscores: {
          concentration: latestScore.concentration,
          liquidity: latestScore.liquidity,
          composition: latestScore.composition,
          quality: latestScore.quality,
          stability: latestScore.stability,
        },
        drivers: latestScore.drivers,
        computedAt: latestScore.computedAt.toISOString(),
      },
      scoreStatus: "scored",
      history,
    });
  } catch (err: unknown) {
    console.error(`[api/score] Error scoring ${trimmed}:`, err);
    return NextResponse.json(
      {
        error: "Failed to compute or retrieve wallet score. Please retry.",
      },
      { status: 500 }
    );
  }
}
