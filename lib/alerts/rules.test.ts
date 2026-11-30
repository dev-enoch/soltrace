import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  validateRuleThreshold,
  createAlertRule,
  listUserRules,
  updateAlertRule,
  deleteAlertRule,
  getAlertHistory,
  AlertRuleError,
} from "./rules";

describe("Alert Rules & History Management", () => {
  const testEmail = `rules_test_${Date.now()}@soltrace.io`;
  const dummyWallet = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
  let testUserId: string;
  let testWalletId: string;
  let createdRuleId: string;

  beforeAll(async () => {
    // Create test user
    const user = await prisma.user.create({
      data: {
        email: testEmail,
        plan: "FREE",
      },
    });
    testUserId = user.id;

    // Create test wallet
    const wallet = await prisma.wallet.upsert({
      where: { address: dummyWallet },
      create: { address: dummyWallet },
      update: {},
    });
    testWalletId = wallet.id;
  });

  afterAll(async () => {
    // Cleanup
    if (testUserId) {
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
  });

  it("validates threshold bounds across rule kinds", () => {
    expect(() => validateRuleThreshold("SCORE_DROP", 0)).toThrow(AlertRuleError);
    expect(() => validateRuleThreshold("SCORE_DROP", 60)).toThrow(AlertRuleError);
    expect(validateRuleThreshold("SCORE_DROP", 10)).toBe(10);

    expect(() => validateRuleThreshold("CONCENTRATION", 5)).toThrow(AlertRuleError);
    expect(validateRuleThreshold("CONCENTRATION", 65)).toBe(65);

    expect(() => validateRuleThreshold("VALUE_MOVE", 2)).toThrow(AlertRuleError);
    expect(validateRuleThreshold("VALUE_MOVE", 25)).toBe(25);
  });

  it("rejects Telegram channel if account is not linked", async () => {
    await expect(
      createAlertRule(testUserId, {
        walletId: testWalletId,
        kind: "SCORE_DROP",
        threshold: 8,
        channel: "TELEGRAM",
      })
    ).rejects.toThrow(/connect Telegram first/i);
  });

  it("creates an alert rule for email successfully", async () => {
    const rule = await createAlertRule(testUserId, {
      walletId: testWalletId,
      kind: "SCORE_DROP",
      threshold: 8,
      channel: "EMAIL",
      cooldownHours: 12,
    });

    expect(rule.id).toBeDefined();
    expect(rule.kind).toBe("SCORE_DROP");
    expect(rule.threshold).toBe(8);
    expect(rule.cooldownHours).toBe(12);
    expect(rule.active).toBe(true);

    createdRuleId = rule.id;
  });

  it("lists alert rules for user", async () => {
    const rules = await listUserRules(testUserId);
    expect(rules.length).toBeGreaterThanOrEqual(1);
    const found = rules.find((r) => r.id === createdRuleId);
    expect(found).toBeDefined();
    expect(found?.walletAddress).toBe(dummyWallet);
  });

  it("updates an existing alert rule", async () => {
    const updated = await updateAlertRule(testUserId, createdRuleId, {
      threshold: 12,
      active: false,
      cooldownHours: 48,
    });

    expect(updated.threshold).toBe(12);
    expect(updated.active).toBe(false);
    expect(updated.cooldownHours).toBe(48);
  });

  it("retrieves alert history for user", async () => {
    // Seed an AlertEvent for this rule
    const dedupe = `test-dedupe-${Date.now()}`;
    await prisma.alertEvent.create({
      data: {
        ruleId: createdRuleId,
        dedupeKey: dedupe,
        status: "sent",
        delivered: true,
        payload: {
          title: "Test Alert",
          message: "Test alert content",
          severity: "warning",
        },
      },
    });

    const history = await getAlertHistory(testUserId);
    expect(history.length).toBeGreaterThanOrEqual(1);
    expect(history[0].ruleId).toBe(createdRuleId);
    expect(history[0].walletAddress).toBe(dummyWallet);
  });

  it("deletes an alert rule", async () => {
    const res = await deleteAlertRule(testUserId, createdRuleId);
    expect(res.success).toBe(true);
    expect(res.deletedId).toBe(createdRuleId);

    const rules = await listUserRules(testUserId);
    const found = rules.find((r) => r.id === createdRuleId);
    expect(found).toBeUndefined();
  });
});
