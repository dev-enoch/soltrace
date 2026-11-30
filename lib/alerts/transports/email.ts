import { Resend } from "resend";
import { TriggeredAlert } from "../evaluator";

const resendApiKey = process.env.RESEND_API_KEY;
const resend = resendApiKey ? new Resend(resendApiKey) : null;
const fromEmail = process.env.ALERT_FROM_EMAIL || "Soltrace Alerts <alerts@soltrace.io>";
const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://soltrace.io";

export interface SendAlertEmailParams {
  to: string;
  alert: TriggeredAlert;
  unsubscribeToken: string;
}

export function buildAlertEmailHtml(params: SendAlertEmailParams): string {
  const { alert, unsubscribeToken } = params;
  const inspectUrl = `${appUrl}/wallet/${alert.walletAddress}`;
  const unsubUrl = `${appUrl}/api/unsubscribe?token=${unsubscribeToken}`;

  const severityColor =
    alert.severity === "critical"
      ? "#ef4444"
      : alert.severity === "warning"
      ? "#f59e0b"
      : "#8b5cf6";

  const severityBg =
    alert.severity === "critical"
      ? "rgba(239, 68, 68, 0.1)"
      : alert.severity === "warning"
      ? "rgba(245, 158, 11, 0.1)"
      : "rgba(139, 92, 246, 0.1)";

  const severityLabel = alert.severity.toUpperCase();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${alert.title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0d0714; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f3e8ff;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #0d0714; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 560px; background-color: #190a28; border: 1px solid #3b1458; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.5);">
          <!-- Header -->
          <tr>
            <td style="padding: 24px 28px 16px 28px; border-bottom: 1px solid #3b1458;">
              <table role="presentation" width="100%">
                <tr>
                  <td>
                    <span style="font-size: 20px; font-weight: 800; color: #c084fc; letter-spacing: -0.5px;">SOLTRACE</span>
                    <span style="font-size: 11px; font-weight: 600; color: #9333ea; background: rgba(147, 51, 234, 0.15); border: 1px solid rgba(147, 51, 234, 0.3); padding: 2px 8px; border-radius: 9999px; margin-left: 8px; vertical-align: middle;">RISK INTELLIGENCE</span>
                  </td>
                  <td align="right">
                    <span style="display: inline-block; font-size: 11px; font-weight: 700; color: ${severityColor}; background-color: ${severityBg}; border: 1px solid ${severityColor}40; padding: 4px 10px; border-radius: 9999px;">
                      ${severityLabel}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Alert Title & Body -->
          <tr>
            <td style="padding: 28px 28px 20px 28px;">
              <h1 style="margin: 0 0 12px 0; font-size: 20px; font-weight: 700; color: #ffffff; line-height: 1.3;">
                ${alert.title}
              </h1>
              <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #d8b4fe;">
                ${alert.message}
              </p>

              <!-- Wallet Info Box -->
              <table role="presentation" width="100%" style="background-color: #240e3a; border: 1px solid #4c1d95; border-radius: 12px; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 16px;">
                    <div style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; color: #a855f7; margin-bottom: 4px;">
                      Monitored Wallet
                    </div>
                    <div style="font-family: monospace; font-size: 13px; color: #ffffff; word-break: break-all;">
                      ${alert.walletAddress}
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Call to Action Button -->
              <table role="presentation" width="100%">
                <tr>
                  <td align="center">
                    <a href="${inspectUrl}" target="_blank" style="display: inline-block; background-color: #9333ea; color: #ffffff; font-size: 14px; font-weight: 600; text-decoration: none; padding: 12px 28px; border-radius: 10px; box-shadow: 0 4px 12px rgba(147, 51, 234, 0.4);">
                      Inspect Wallet on Soltrace &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 28px; background-color: #120520; border-top: 1px solid #3b1458; text-align: center;">
              <p style="margin: 0 0 8px 0; font-size: 12px; color: #a855f7;">
                You received this because you have an active alert rule on Soltrace.
              </p>
              <p style="margin: 0; font-size: 11px; color: #7e22ce;">
                <a href="${unsubUrl}" style="color: #c084fc; text-decoration: underline;">Unsubscribe from all alerts</a> &bull;
                <a href="${appUrl}" style="color: #c084fc; text-decoration: underline;">Notification Settings</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Dispatches an email notification via Resend.
 */
export async function sendAlertEmail(
  params: SendAlertEmailParams
): Promise<{ success: boolean; messageId: string }> {
  const html = buildAlertEmailHtml(params);

  if (!resend) {
    console.info(
      `[email:mock] Simulated alert email sent to ${params.to} for rule ${params.alert.ruleId}: "${params.alert.title}"`
    );
    return { success: true, messageId: `mock_email_${Date.now()}` };
  }

  const { data, error } = await resend.emails.send({
    from: fromEmail,
    to: params.to,
    subject: `[Soltrace Alert] ${params.alert.title}`,
    html,
  });

  if (error || !data) {
    throw new Error(error?.message || "Failed to deliver email via Resend.");
  }

  return { success: true, messageId: data.id };
}
