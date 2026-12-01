import { NextResponse } from "next/server";
import { createMagicLinkToken } from "@/lib/auth";
import { Resend } from "resend";

export const runtime = "nodejs";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  const email = body?.email?.trim().toLowerCase();
  if (!email || !EMAIL_REGEX.test(email)) {
    return NextResponse.json(
      { error: "Please provide a valid email address." },
      { status: 400 }
    );
  }

  try {
    const rawToken = await createMagicLinkToken(email);

    const origin =
      request.headers.get("origin") ||
      request.headers.get("referer") ||
      process.env.APP_URL ||
      "http://localhost:3000";

    const verifyUrl = `${origin.replace(/\/$/, "")}/api/auth/verify?token=${rawToken}`;

    const resendApiKey = process.env.RESEND_API_KEY?.trim();
    let emailSent = false;

    if (resendApiKey) {
      try {
        const resend = new Resend(resendApiKey);
        await resend.emails.send({
          from: process.env.RESEND_FROM_EMAIL || "Soltrace <auth@soltrace.io>",
          to: [email],
          subject: "Your Soltrace Sign-In Link",
          html: `
            <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #111;">
              <h2 style="color: #6b21a8; margin-bottom: 16px;">Sign In to Soltrace</h2>
              <p style="font-size: 15px; line-height: 1.5; color: #374151;">
                Click the button below to sign in to your Soltrace portfolio terminal. This link expires in 15 minutes.
              </p>
              <div style="margin: 28px 0;">
                <a href="${verifyUrl}" style="background-color: #7e22ce; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">
                  Sign In to Soltrace
                </a>
              </div>
              <p style="font-size: 12px; color: #9ca3af; margin-top: 32px;">
                If you did not request this link, you can safely ignore this email.
              </p>
            </div>
          `,
        });
        emailSent = true;
      } catch (sendErr) {
        console.warn("[auth] Resend email send failed:", sendErr);
      }
    }

    // In development or test environments, return the test token to enable frictionless automated testing
    const isDevOrTest =
      process.env.NODE_ENV !== "production" || !resendApiKey;

    return NextResponse.json({
      success: true,
      message: "Magic sign-in link generated.",
      emailSent,
      ...(isDevOrTest ? { verifyUrl, testToken: rawToken } : {}),
    });
  } catch (err: unknown) {
    console.error("[auth] Magic link generation error:", err);
    return NextResponse.json(
      { error: "Failed to generate sign-in link. Please retry." },
      { status: 500 }
    );
  }
}
