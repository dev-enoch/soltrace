import { Queue, QueueOptions } from "bullmq";
import { getIORedisConnection } from "@/lib/queue";
import { prisma } from "@/lib/prisma";
import { getRedis } from "@/lib/redis";
import { TriggeredAlert } from "./evaluator";
import { sendAlertEmail } from "./transports/email";
import { sendAlertTelegram } from "./transports/telegram";

export interface DeliveryJobData {
  alertEventId: string;
  ruleId: string;
  userId: string;
  channel: "EMAIL" | "TELEGRAM";
  recipient: string;
  alert: TriggeredAlert;
  unsubscribeToken?: string;
}

let deliveryQueueInstance: Queue<DeliveryJobData> | null = null;

export function getDeliveryQueue(): Queue<DeliveryJobData> | null {
  if (deliveryQueueInstance) return deliveryQueueInstance;
  const connection = getIORedisConnection();
  if (!connection) return null;

  const opts: QueueOptions = {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 60000, // 1 minute initial delay, backoff over 1 hour
      },
      removeOnComplete: true,
      removeOnFail: 50,
    },
  };

  deliveryQueueInstance = new Queue<DeliveryJobData>("delivery", opts);
  return deliveryQueueInstance;
}

/**
 * Checks and increments the user's hourly notification rate limit (max 5 alerts/hour).
 * Returns true if permitted, false if rate limited.
 */
export async function checkHourlyRateLimit(
  userId: string,
  maxPerHour: number = 5
): Promise<boolean> {
  const redis = getRedis();
  if (!redis) return true; // Fail open if Redis unavailable

  const currentHourBucket = new Date().toISOString().slice(0, 13); // YYYY-MM-DDTHH
  const key = `ratelimit:alerts:${userId}:${currentHourBucket}`;

  try {
    const current = await redis.incr(key);
    if (current === 1) {
      // Set TTL to 1 hour (3600 seconds)
      await redis.expire(key, 3600);
    }
    return current <= maxPerHour;
  } catch (err) {
    console.warn("[delivery:ratelimit] Redis check failed:", err);
    return true; // Fail open
  }
}

/**
 * Enqueues an alert for asynchronous background delivery.
 */
export async function enqueueAlertDelivery(
  params: DeliveryJobData
): Promise<{ success: boolean; eventId: string }> {
  const queue = getDeliveryQueue();

  if (!queue) {
    // If Redis is not available, execute synchronously as fallback
    const result = await processAlertDelivery(params);
    return { success: result.success, eventId: params.alertEventId };
  }

  await queue.add("deliver_alert", params, {
    jobId: `alert_${params.alertEventId}`,
  });

  return { success: true, eventId: params.alertEventId };
}

/**
 * Core delivery processor called by the BullMQ worker.
 */
export async function processAlertDelivery(
  data: DeliveryJobData,
  attemptNumber: number = 1
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const { alertEventId, ruleId, userId, channel, recipient, alert, unsubscribeToken } = data;

  // 1. Check Rate Limit
  const allowed = await checkHourlyRateLimit(userId, 5);
  if (!allowed) {
    console.warn(`[delivery] Rate limit exceeded for user ${userId}. Deferring alert.`);
    await prisma.alertEvent.update({
      where: { id: alertEventId },
      data: {
        status: "rate_limited",
        lastError: "Exceeded max 5 alerts per hour limit.",
      },
    }).catch(() => {});
    return { success: false, error: "Rate limit exceeded" };
  }

  try {
    let result: { success: boolean; messageId: string };

    if (channel === "EMAIL") {
      result = await sendAlertEmail({
        to: recipient,
        alert,
        unsubscribeToken: unsubscribeToken || "unsub_token",
      });
    } else if (channel === "TELEGRAM") {
      result = await sendAlertTelegram({
        chatId: recipient,
        alert,
      });
    } else {
      throw new Error(`Unsupported notification channel: ${channel}`);
    }

    // Mark delivery success in database
    await prisma.alertEvent.update({
      where: { id: alertEventId },
      data: {
        delivered: true,
        status: "sent",
        attemptCount: attemptNumber,
        lastError: null,
      },
    });

    // Update rule firing state and baseline
    await prisma.alertRule.update({
      where: { id: ruleId },
      data: {
        lastFired: new Date(),
        ...(alert.newBaseline !== undefined ? { lastBaseline: alert.newBaseline } : {}),
      },
    });

    return { success: true, messageId: result.messageId };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Delivery failure";

    // Update event record with error details
    await prisma.alertEvent.update({
      where: { id: alertEventId },
      data: {
        status: attemptNumber >= 3 ? "failed" : "queued",
        attemptCount: attemptNumber,
        lastError: errorMsg,
      },
    }).catch(() => {});

    throw err;
  }
}
