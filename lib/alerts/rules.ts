import { prisma } from "@/lib/prisma";
import { isValidAddress } from "@/lib/base58";
import { RuleKind, Channel } from "@prisma/client";

export interface CreateRuleInput {
  walletAddress?: string;
  walletId?: string;
  kind: RuleKind;
  threshold: number;
  channel: Channel;
  cooldownHours?: number;
}

export interface UpdateRuleInput {
  active?: boolean;
  threshold?: number;
  channel?: Channel;
  cooldownHours?: number;
}

export class AlertRuleError extends Error {
  constructor(message: string, public statusCode: number = 400) {
    super(message);
    this.name = "AlertRuleError";
  }
}

/**
 * Validates threshold bounds based on rule kind.
 */
export function validateRuleThreshold(kind: RuleKind, threshold: number): number {
  if (typeof threshold !== "number" || isNaN(threshold)) {
    throw new AlertRuleError("Threshold must be a valid numeric value.", 400);
  }

  switch (kind) {
    case "SCORE_DROP":
      if (threshold < 1 || threshold > 50) {
        throw new AlertRuleError("SCORE_DROP threshold must be between 1 and 50 points.", 400);
      }
      break;
    case "CONCENTRATION":
      if (threshold < 10 || threshold > 100) {
        throw new AlertRuleError("CONCENTRATION threshold must be between 10% and 100%.", 400);
      }
      break;
    case "NEW_LARGE_TOKEN":
      if (threshold < 1 || threshold > 100) {
        throw new AlertRuleError("NEW_LARGE_TOKEN threshold must be between 1% and 100%.", 400);
      }
      break;
    case "VALUE_MOVE":
      if (threshold < 5 || threshold > 500) {
        throw new AlertRuleError("VALUE_MOVE threshold must be between 5% and 500%.", 400);
      }
      break;
    case "LIQUIDITY":
      if (threshold < 1 || threshold > 100) {
        throw new AlertRuleError("LIQUIDITY threshold must be between 1 and 100 (score/ratio).", 400);
      }
      break;
    case "DUST_GROWTH":
      if (threshold < 1 || threshold > 10000) {
        throw new AlertRuleError("DUST_GROWTH threshold must be between 1 and 10,000 tokens.", 400);
      }
      break;
    default:
      throw new AlertRuleError(`Unsupported rule kind: ${kind}`, 400);
  }

  return threshold;
}

/**
 * List all alert rules configured for a user, optionally filtered by wallet.
 */
export async function listUserRules(
  userId: string,
  filter?: { walletId?: string; address?: string }
) {
  let walletId = filter?.walletId;

  if (filter?.address) {
    const wallet = await prisma.wallet.findUnique({
      where: { address: filter.address },
      select: { id: true },
    });
    if (!wallet) return [];
    walletId = wallet.id;
  }

  const rules = await prisma.alertRule.findMany({
    where: {
      userId,
      ...(walletId ? { walletId } : {}),
    },
    include: {
      wallet: {
        select: {
          address: true,
        },
      },
    },
    orderBy: { id: "desc" },
  });

  return rules.map((r) => ({
    id: r.id,
    userId: r.userId,
    walletId: r.walletId,
    walletAddress: r.wallet.address,
    kind: r.kind,
    threshold: r.threshold,
    channel: r.channel,
    active: r.active,
    cooldownHours: r.cooldownHours,
    lastFired: r.lastFired,
    lastBaseline: r.lastBaseline,
  }));
}

/**
 * Create a new alert rule for a user's wallet.
 */
export async function createAlertRule(userId: string, input: CreateRuleInput) {
  const { kind, channel } = input;
  const threshold = validateRuleThreshold(kind, input.threshold);
  const cooldownHours = Math.max(1, Math.min(168, input.cooldownHours ?? 24));

  // Resolve user to verify channel eligibility
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, telegramChatId: true },
  });

  if (!user) {
    throw new AlertRuleError("User account not found.", 404);
  }

  if (channel === "EMAIL" && !user.email) {
    throw new AlertRuleError("Cannot configure EMAIL alert without a registered email address.", 400);
  }

  if (channel === "TELEGRAM" && !user.telegramChatId) {
    throw new AlertRuleError("Cannot configure TELEGRAM alert: no Telegram account is linked. Please connect Telegram first.", 400);
  }

  // Resolve wallet
  let walletId = input.walletId;
  if (!walletId && input.walletAddress) {
    if (!isValidAddress(input.walletAddress)) {
      throw new AlertRuleError("Invalid Solana wallet address format.", 400);
    }
    const wallet = await prisma.wallet.upsert({
      where: { address: input.walletAddress },
      create: { address: input.walletAddress },
      update: {},
      select: { id: true },
    });
    walletId = wallet.id;
  }

  if (!walletId) {
    throw new AlertRuleError("Either walletId or walletAddress is required.", 400);
  }

  // Check if identical rule already exists for this user and wallet
  const existing = await prisma.alertRule.findFirst({
    where: {
      userId,
      walletId,
      kind,
      channel,
    },
  });

  if (existing) {
    // Update existing rule threshold and re-activate
    return prisma.alertRule.update({
      where: { id: existing.id },
      data: {
        threshold,
        active: true,
        cooldownHours,
      },
      include: {
        wallet: { select: { address: true } },
      },
    });
  }

  return prisma.alertRule.create({
    data: {
      userId,
      walletId,
      kind,
      threshold,
      channel,
      cooldownHours,
      active: true,
    },
    include: {
      wallet: { select: { address: true } },
    },
  });
}

/**
 * Update an existing alert rule.
 */
export async function updateAlertRule(
  userId: string,
  ruleId: string,
  input: UpdateRuleInput
) {
  const rule = await prisma.alertRule.findUnique({
    where: { id: ruleId },
  });

  if (!rule || rule.userId !== userId) {
    throw new AlertRuleError("Alert rule not found or unauthorized.", 404);
  }

  const updateData: {
    active?: boolean;
    threshold?: number;
    channel?: Channel;
    cooldownHours?: number;
  } = {};

  if (input.active !== undefined) {
    updateData.active = Boolean(input.active);
  }

  if (input.threshold !== undefined) {
    updateData.threshold = validateRuleThreshold(rule.kind, input.threshold);
  }

  if (input.cooldownHours !== undefined) {
    updateData.cooldownHours = Math.max(1, Math.min(168, input.cooldownHours));
  }

  if (input.channel) {
    if (input.channel === "TELEGRAM") {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { telegramChatId: true },
      });
      if (!user?.telegramChatId) {
        throw new AlertRuleError("Cannot switch to TELEGRAM: account not linked to Telegram bot.", 400);
      }
    }
    updateData.channel = input.channel;
  }

  return prisma.alertRule.update({
    where: { id: ruleId },
    data: updateData,
    include: {
      wallet: { select: { address: true } },
    },
  });
}

/**
 * Delete an alert rule.
 */
export async function deleteAlertRule(userId: string, ruleId: string) {
  const rule = await prisma.alertRule.findUnique({
    where: { id: ruleId },
  });

  if (!rule || rule.userId !== userId) {
    throw new AlertRuleError("Alert rule not found or unauthorized.", 404);
  }

  await prisma.alertRule.delete({
    where: { id: ruleId },
  });

  return { success: true, deletedId: ruleId };
}

/**
 * Create standard default rules for a newly watched wallet.
 */
export async function createDefaultRulesForWallet(
  userId: string,
  walletId: string,
  channel: Channel = "EMAIL"
) {
  const defaults: Array<{ kind: RuleKind; threshold: number }> = [
    { kind: "SCORE_DROP", threshold: 8 },
    { kind: "CONCENTRATION", threshold: 60 },
    { kind: "NEW_LARGE_TOKEN", threshold: 10 },
  ];

  for (const item of defaults) {
    await prisma.alertRule.upsert({
      where: {
        id: `default_${userId}_${walletId}_${item.kind}`,
      },
      create: {
        id: `default_${userId}_${walletId}_${item.kind}`,
        userId,
        walletId,
        kind: item.kind,
        threshold: item.threshold,
        channel,
        active: true,
      },
      update: {},
    }).catch(() => {
      // Ignore if collision or duplicate
    });
  }
}

/**
 * Get notification history for a user across all their rules.
 */
export async function getAlertHistory(
  userId: string,
  options?: { limit?: number; walletId?: string }
) {
  const limit = Math.min(100, Math.max(1, options?.limit ?? 30));

  const events = await prisma.alertEvent.findMany({
    where: {
      rule: {
        userId,
        ...(options?.walletId ? { walletId: options.walletId } : {}),
      },
    },
    include: {
      rule: {
        include: {
          wallet: { select: { address: true } },
        },
      },
    },
    orderBy: { firedAt: "desc" },
    take: limit,
  });

  return events.map((e) => ({
    id: e.id,
    ruleId: e.ruleId,
    ruleKind: e.rule.kind,
    channel: e.rule.channel,
    walletAddress: e.rule.wallet.address,
    firedAt: e.firedAt,
    delivered: e.delivered,
    status: e.status,
    attemptCount: e.attemptCount,
    payload: e.payload,
  }));
}
