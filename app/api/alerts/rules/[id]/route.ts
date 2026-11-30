import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import {
  updateAlertRule,
  deleteAlertRule,
  AlertRuleError,
} from "@/lib/alerts/rules";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required to update alert rules." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { error: "Rule ID parameter is required." },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const updated = await updateAlertRule(user.id, id, {
      active: body.active,
      threshold: body.threshold,
      channel: body.channel,
      cooldownHours: body.cooldownHours,
    });

    return NextResponse.json({
      success: true,
      rule: updated,
    });
  } catch (err: unknown) {
    if (err instanceof AlertRuleError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    const message = err instanceof Error ? err.message : "Failed to update rule.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required to delete alert rules." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { error: "Rule ID parameter is required." },
        { status: 400 }
      );
    }

    const result = await deleteAlertRule(user.id, id);

    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof AlertRuleError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    const message = err instanceof Error ? err.message : "Failed to delete rule.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
