import { TriggeredAlert } from "../evaluator";
import { prisma } from "@/lib/prisma";
import { isValidAddress } from "@/lib/base58";
import { ingestWallet } from "@/lib/ingest";
import { addWalletToWatchlist } from "@/lib/watchlist";

const botToken = process.env.TELEGRAM_BOT_TOKEN;
const appUrl =
  process.env.APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://soltrace.io");

export interface SendTelegramAlertParams {
  chatId: string;
  alert: TriggeredAlert;
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: {
      id: number | string;
      first_name?: string;
      username?: string;
    };
    from?: {
      id: number | string;
      first_name?: string;
      username?: string;
    };
    text?: string;
    date: number;
  };
}

export function buildAlertTelegramMarkdown(alert: TriggeredAlert): string {
  const shortAddr =
    alert.walletAddress.length >= 8
      ? `${alert.walletAddress.slice(0, 4)}...${alert.walletAddress.slice(-4)}`
      : alert.walletAddress;

  const emoji =
    alert.severity === "critical"
      ? "🚨"
      : alert.severity === "warning"
      ? "⚠️"
      : "ℹ️";

  return `${emoji} *SOLTRACE ALERT: ${alert.title}*

*Wallet:* \`${shortAddr}\`
*Severity:* ${alert.severity.toUpperCase()}
*Details:* ${alert.message}

🔗 [Inspect Wallet on Soltrace](${appUrl}/wallet/${alert.walletAddress})`;
}

/**
 * Sends a Telegram message via the Bot API.
 */
export async function sendTelegramMessage(
  chatId: string | number,
  text: string,
  parseMode: "Markdown" | "HTML" = "Markdown"
): Promise<{ success: boolean; messageId: string }> {
  if (!botToken) {
    console.info(
      `[telegram:mock] Simulated message to chat ${chatId}: "${text.slice(0, 60)}..."`
    );
    return { success: true, messageId: `mock_tg_${Date.now()}` };
  }

  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: parseMode,
      disable_web_page_preview: false,
    }),
  });

  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.description || "Failed to send Telegram message.");
  }

  return { success: true, messageId: String(data.result?.message_id) };
}

/**
 * Dispatches an alert notification via Telegram.
 */
export async function sendAlertTelegram(
  params: SendTelegramAlertParams
): Promise<{ success: boolean; messageId: string }> {
  const text = buildAlertTelegramMarkdown(params.alert);
  return sendTelegramMessage(params.chatId, text, "Markdown");
}

/**
 * Handles incoming webhook updates from Telegram Bot API.
 */
export async function handleTelegramWebhook(update: TelegramUpdate): Promise<string> {
  const msg = update.message;
  if (!msg || !msg.text) return "No message content";

  const chatId = String(msg.chat.id);
  const rawText = msg.text.trim();
  const [command, ...args] = rawText.split(/\s+/);

  switch (command.toLowerCase()) {
    case "/start": {
      const linkToken = args[0];
      if (linkToken) {
        // Find session or magic link token to bind chat ID
        const session = await prisma.session.findUnique({
          where: { token: linkToken },
          include: { user: true },
        });

        if (session) {
          await prisma.user.update({
            where: { id: session.userId },
            data: { telegramChatId: chatId, telegram: msg.from?.username || null },
          });

          await sendTelegramMessage(
            chatId,
            `✅ *Account Linked!* Your Soltrace account (\`${session.user.email}\`) is now connected to Telegram. You will receive active alerts here.`
          );
          return "Linked account successfully";
        }
      }

      await sendTelegramMessage(
        chatId,
        `👋 *Welcome to Soltrace Bot!*

Monitor Solana wallet risk & receive real-time portfolio alerts.

*Available Commands:*
• \`/score <address>\` - Instant risk score & metrics
• \`/watch <address>\` - Add wallet to your watchlist
• \`/alerts\` - View active monitored alerts
• \`/mute <hours>\` - Pause notifications
• \`/stop\` - Disable all alerts`
      );
      return "Start command handled";
    }

    case "/score": {
      const address = args[0];
      if (!address || !isValidAddress(address)) {
        await sendTelegramMessage(
          chatId,
          "❌ Please provide a valid Solana wallet address.\nExample: `/score 7xKX...gAsU`"
        );
        return "Invalid address";
      }

      await sendTelegramMessage(chatId, `🔍 Analyzing wallet \`${address.slice(0, 4)}...${address.slice(-4)}\`...`);

      try {
        const result = await ingestWallet(address);
        const score = result.score;
        if (score && score.status === "scored") {
          const resp = `🛡️ *Soltrace Risk Score: ${score.total}/100*
*Band:* ${score.band}

*Key Drivers:*
• Concentration: ${score.drivers[0]?.impact === "positive" ? "✅" : "⚠️"} ${score.drivers[0]?.factor || "N/A"}
• Liquidity: ${score.drivers[1]?.impact === "positive" ? "✅" : "⚠️"} ${score.drivers[1]?.factor || "N/A"}

🔗 [View Full Breakdown](${appUrl}/wallet/${address})`;
          await sendTelegramMessage(chatId, resp);
        } else {
          await sendTelegramMessage(chatId, `ℹ️ Ingestion completed. Insufficient balance or trade history to compute risk score.`);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Analysis failed";
        await sendTelegramMessage(chatId, `❌ Analysis failed: ${msg}`);
      }
      return "Score command handled";
    }

    case "/watch": {
      const address = args[0];
      if (!address || !isValidAddress(address)) {
        await sendTelegramMessage(chatId, "❌ Please provide a valid Base58 Solana address.\nExample: `/watch 7xKX...gAsU`");
        return "Invalid address";
      }

      const user = await prisma.user.findUnique({
        where: { telegramChatId: chatId },
      });

      if (!user) {
        await sendTelegramMessage(
          chatId,
          `⚠️ Your Telegram account is not yet linked to Soltrace.\nPlease sign in on ${appUrl} and click "Connect Telegram".`
        );
        return "User not linked";
      }

      try {
        await addWalletToWatchlist(user.id, address);
        await sendTelegramMessage(
          chatId,
          `✅ Wallet \`${address.slice(0, 4)}...${address.slice(-4)}\` added to your watchlist!`
        );
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : "Failed to add wallet";
        await sendTelegramMessage(chatId, `⚠️ ${errMsg}`);
      }
      return "Watch command handled";
    }

    case "/alerts": {
      const user = await prisma.user.findUnique({
        where: { telegramChatId: chatId },
        include: {
          alertRules: {
            where: { active: true },
            include: { wallet: true },
          },
        },
      });

      if (!user || !user.alertRules.length) {
        await sendTelegramMessage(chatId, "ℹ️ You currently have no active alert rules.");
        return "No alerts";
      }

      const list = user.alertRules
        .map(
          (r, i) =>
            `${i + 1}. *${r.kind}* on \`${r.wallet.address.slice(0, 4)}...${r.wallet.address.slice(-4)}\` (Threshold: ${r.threshold})`
        )
        .join("\n");

      await sendTelegramMessage(chatId, `🔔 *Active Alert Rules:*\n\n${list}`);
      return "Alerts command handled";
    }

    case "/mute": {
      const hours = parseInt(args[0] || "8", 10);
      const user = await prisma.user.findUnique({ where: { telegramChatId: chatId } });
      if (user) {
        const now = new Date();
        const start = now.getUTCHours();
        const end = (start + hours) % 24;
        await prisma.user.update({
          where: { id: user.id },
          data: { quietHoursStart: start, quietHoursEnd: end },
        });
        await sendTelegramMessage(chatId, `🔕 Muted non-critical alerts for the next ${hours} hours.`);
      } else {
        await sendTelegramMessage(chatId, "⚠️ Please link your Soltrace account first.");
      }
      return "Mute command handled";
    }

    case "/stop": {
      await prisma.user.updateMany({
        where: { telegramChatId: chatId },
        data: { unsubscribed: true },
      });
      await sendTelegramMessage(
        chatId,
        "🛑 You have unsubscribed from all Soltrace notifications. Send `/start` at any time to resume."
      );
      return "Stop command handled";
    }

    default:
      await sendTelegramMessage(
        chatId,
        "❓ Unknown command. Type `/start` to see available commands."
      );
      return "Unknown command";
  }
}
