import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  buildWeeklyDigestHtml,
  countVisibleWords,
  generateWeeklyDigestData,
  getIsoWeekKey,
  isMondayDigestWindow,
  sendWeeklyDigest,
} from "./digest";
import { GET as unsubscribeGet, POST as unsubscribePost } from "@/app/api/unsubscribe/route";
import { DELETE as deleteAccount } from "@/app/api/user/delete/route";

describe("Weekly Digest, 1-Click Unsubscribe & Account Deletion", () => {
  const testEmail = `digest_${Date.now()}@soltrace.io`;
  const dummyWallet = `7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU`;
  let testUserId: string;
  let unsubscribeToken: string;
  let testWalletId: string;
  let createdSnapIds: string[] = [];

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        email: testEmail,
        plan: "PRO",
      },
    });
    testUserId = user.id;
    unsubscribeToken = user.unsubscribeToken;

    const wallet = await prisma.wallet.upsert({
      where: { address: dummyWallet },
      create: { address: dummyWallet },
      update: {},
    });
    testWalletId = wallet.id;

    await prisma.watchedWallet.create({
      data: {
        userId: testUserId,
        walletId: testWalletId,
        label: "Treasury",
      },
    });

    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const prevSnap = await prisma.snapshot.create({
      data: {
        walletId: testWalletId,
        takenAt: eightDaysAgo,
        slot: BigInt(100000),
        totalUsd: 10000,
        pricedPct: 100,
        score: {
          create: {
            scoreVersion: "v1",
            total: 72,
            band: "B",
            concentration: 65,
            liquidity: 80,
            composition: 75,
            quality: 70,
            stability: 70,
            drivers: [],
          },
        },
        holdings: {
          create: [
            {
              mint: "So11111111111111111111111111111111111111112",
              symbol: "SOL",
              amount: 40,
              priceUsd: 150,
              valueUsd: 6000,
              decimals: 9,
              isDust: false,
            },
            {
              mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
              symbol: "USDC",
              amount: 4000,
              priceUsd: 1,
              valueUsd: 4000,
              decimals: 6,
              isDust: false,
            },
          ],
        },
      },
    });

    const currSnap = await prisma.snapshot.create({
      data: {
        walletId: testWalletId,
        takenAt: new Date(),
        slot: BigInt(100100),
        totalUsd: 12500,
        pricedPct: 100,
        score: {
          create: {
            scoreVersion: "v1",
            total: 78,
            band: "B",
            concentration: 70,
            liquidity: 85,
            composition: 80,
            quality: 75,
            stability: 80,
            drivers: [],
          },
        },
        holdings: {
          create: [
            {
              mint: "So11111111111111111111111111111111111111112",
              symbol: "SOL",
              amount: 50,
              priceUsd: 170,
              valueUsd: 8500,
              decimals: 9,
              isDust: false,
            },
            {
              mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
              symbol: "USDC",
              amount: 4000,
              priceUsd: 1,
              valueUsd: 4000,
              decimals: 6,
              isDust: false,
            },
          ],
        },
      },
    });

    createdSnapIds = [prevSnap.id, currSnap.id];
  });

  afterAll(async () => {
    if (createdSnapIds.length) {
      await prisma.snapshot.deleteMany({
        where: { id: { in: createdSnapIds } },
      }).catch(() => {});
    }
    if (testUserId) {
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
  });

  it("detects Monday 08:00 UTC digest window and formats ISO week keys", () => {
    // 2026-11-30 is Monday
    expect(isMondayDigestWindow(new Date("2026-11-30T08:15:00Z"))).toBe(true);
    expect(isMondayDigestWindow(new Date("2026-11-30T09:00:00Z"))).toBe(false);
    expect(isMondayDigestWindow(new Date("2026-12-01T08:15:00Z"))).toBe(false);
    expect(getIsoWeekKey(new Date("2026-11-30T08:15:00Z"))).toMatch(/^2026-W\d{2}$/);
  });

  it("generates weekly digest metrics, renders HTML under 40KB and under 200 words, and sends", async () => {
    const digest = await generateWeeklyDigestData(testUserId);
    expect(digest).not.toBeNull();
    expect(digest!.avgScoreNow).toBe(78);
    expect(digest!.avgScoreLastWeek).toBe(72);
    expect(digest!.scoreDelta).toBe(6);
    expect(digest!.cohortAvgScore).not.toBeNull();
    expect(digest!.topMoves.length).toBeGreaterThanOrEqual(1);
    expect(digest!.topMoves.length).toBeLessThanOrEqual(3);
    expect(digest!.topMoves[0].asset).toBe("SOL");
    expect(digest!.recommendation.length).toBeGreaterThan(10);

    const html = buildWeeklyDigestHtml(digest!);
    const byteLength = Buffer.byteLength(html, "utf8");
    const words = countVisibleWords(html);

    expect(byteLength).toBeLessThan(40960);
    expect(words).toBeLessThan(200);
    expect(html).toContain(unsubscribeToken);
    expect(html).toContain("78/100");

    const sendRes = await sendWeeklyDigest(digest!);
    expect(sendRes.success).toBe(true);
  });

  it("processes 1-click unsubscribe without login via GET and POST", async () => {
    const reqGet = new NextRequest(
      `http://localhost:3000/api/unsubscribe?token=${unsubscribeToken}&format=json`
    );
    const resGet = await unsubscribeGet(reqGet);
    expect(resGet.status).toBe(200);
    const jsonGet = await resGet.json();
    expect(jsonGet.unsubscribed).toBe(true);

    const updatedUser = await prisma.user.findUnique({ where: { id: testUserId } });
    expect(updatedUser?.unsubscribed).toBe(true);

    // Digest generation skips unsubscribed users
    const digestAfter = await generateWeeklyDigestData(testUserId);
    expect(digestAfter).toBeNull();

    // POST unsubscribe also succeeds idempotently
    const reqPost = new NextRequest("http://localhost:3000/api/unsubscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: unsubscribeToken }),
    });
    const resPost = await unsubscribePost(reqPost);
    expect(resPost.status).toBe(200);
  });

  it("deletes user account and clears session on DELETE /api/user/delete", async () => {
    const { token } = await createSession(testUserId);

    const req = new NextRequest("http://localhost:3000/api/user/delete", {
      method: "DELETE",
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
    });

    const res = await deleteAccount(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.deletedUserId).toBe(testUserId);

    // Verify cascade deleted user and watched wallets
    const deletedUser = await prisma.user.findUnique({ where: { id: testUserId } });
    expect(deletedUser).toBeNull();
    const sessions = await prisma.session.findMany({ where: { userId: testUserId } });
    expect(sessions).toHaveLength(0);

    testUserId = ""; // Already deleted
  });
});
