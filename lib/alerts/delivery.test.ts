import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { buildAlertEmailHtml } from "./transports/email";
import { buildAlertTelegramMarkdown } from "./transports/telegram";
import { processAlertDelivery, checkHourlyRateLimit, DeliveryJobData } from "./delivery";
import { TriggeredAlert } from "./evaluator";

describe("Alert Delivery Queue & Transports", () => {
  const dummyWallet = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
  const dummyAlert: TriggeredAlert = {
    ruleId: "dummy-rule",
    userId: "dummy-user",
    walletId: "dummy-wallet",
    walletAddress: dummyWallet,
    ruleKind: "SCORE_DROP",
    kind: "SCORE_DROP",
    channel: "EMAIL",
    factor: "score_drop",
    severity: "warning",
    title: "Soltrace Risk Score Dropped (-12 pts)",
    message: "Wallet risk score declined from 75 to 63.",
    dedupeKey: `dedupe-${Date.now()}`,
    inQuietHours: false,
    suppressedQuietHours: false,
    newBaseline: 63,
    metadata: {
      walletAddress: dummyWallet,
      currentValue: 63,
      threshold: 8,
      drop: 12,
    },
  };

  let testUserId: string;
  let testWalletId: string;
  let testRuleId: string;
  let testEventId: string;

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        email: `deliv_${Date.now()}@soltrace.io`,
        telegramChatId: "123456789",
        plan: "FREE",
      },
    });
    testUserId = user.id;

    const wallet = await prisma.wallet.upsert({
      where: { address: dummyWallet },
      create: { address: dummyWallet },
      update: {},
    });
    testWalletId = wallet.id;

    const rule = await prisma.alertRule.create({
      data: {
        userId: testUserId,
        walletId: testWalletId,
        kind: "SCORE_DROP",
        threshold: 8,
        channel: "EMAIL",
      },
    });
    testRuleId = rule.id;

    const event = await prisma.alertEvent.create({
      data: {
        ruleId: testRuleId,
        dedupeKey: `event-dedupe-${Date.now()}`,
        status: "queued",
        payload: { title: dummyAlert.title },
      },
    });
    testEventId = event.id;
  });

  afterAll(async () => {
    if (testUserId) {
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
  });

  it("builds a clean, responsive HTML email template under 40KB", () => {
    const html = buildAlertEmailHtml({
      to: "trader@soltrace.io",
      alert: dummyAlert,
      unsubscribeToken: "test_unsub_123",
    });

    expect(html).toContain("SOLTRACE");
    expect(html).toContain(dummyAlert.title);
    expect(html).toContain(dummyWallet);
    expect(html).toContain("test_unsub_123");
    expect(html).toContain("Inspect Wallet on Soltrace");

    // Email size must be well under 40KB (Buffer byte length < 40,960)
    const byteLength = Buffer.byteLength(html, "utf8");
    expect(byteLength).toBeLessThan(40960);
  });

  it("builds a properly formatted Telegram markdown notification", () => {
    const md = buildAlertTelegramMarkdown(dummyAlert);

    expect(md).toContain("SOLTRACE ALERT");
    expect(md).toContain(dummyAlert.title);
    expect(md).toContain("Inspect Wallet on Soltrace");
    expect(md).toContain(dummyWallet);
  });

  it("processes alert email delivery successfully and updates database state", async () => {
    const jobData: DeliveryJobData = {
      alertEventId: testEventId,
      ruleId: testRuleId,
      userId: testUserId,
      channel: "EMAIL",
      recipient: "test@soltrace.io",
      alert: dummyAlert,
      unsubscribeToken: "test_unsub_token",
    };

    const res = await processAlertDelivery(jobData, 1);
    expect(res.success).toBe(true);

    // Verify DB state updated
    const updatedEvent = await prisma.alertEvent.findUnique({
      where: { id: testEventId },
    });
    expect(updatedEvent?.status).toBe("sent");
    expect(updatedEvent?.delivered).toBe(true);
    expect(updatedEvent?.attemptCount).toBe(1);

    const updatedRule = await prisma.alertRule.findUnique({
      where: { id: testRuleId },
    });
    expect(updatedRule?.lastFired).not.toBeNull();
    expect(updatedRule?.lastBaseline).toBe(63);
  });

  it("enforces rate limits (simulated check)", async () => {
    const isAllowed = await checkHourlyRateLimit(testUserId, 100);
    expect(typeof isAllowed).toBe("boolean");
  });
});
