import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import {
  listUserRules,
  createAlertRule,
  AlertRuleError,
} from "@/lib/alerts/rules";

export async function GET(request: NextRequest) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required to view alert rules." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const address = searchParams.get("address") || undefined;
    const walletId = searchParams.get("walletId") || undefined;

    const rules = await listUserRules(user.id, { address, walletId });

    return NextResponse.json({
      success: true,
      rules,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to fetch alert rules.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required to create alert rules." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON body provided." },
        { status: 400 }
      );
    }

    const { walletAddress, walletId, kind, threshold, channel, cooldownHours } =
      body;

    if (!kind || typeof threshold !== "number" || !channel) {
      return NextResponse.json(
        {
          error:
            "Missing required fields: 'kind', 'threshold' (number), and 'channel' are required.",
        },
        { status: 400 }
      );
    }

    const rule = await createAlertRule(user.id, {
      walletAddress,
      walletId,
      kind,
      threshold,
      channel,
      cooldownHours,
    });

    return NextResponse.json(
      {
        success: true,
        rule,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err instanceof AlertRuleError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    const message = err instanceof Error ? err.message : "Internal server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
