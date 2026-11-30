import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { getAlertHistory } from "@/lib/alerts/rules";

export async function GET(request: NextRequest) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required to view alert history." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const limit = searchParams.get("limit")
      ? parseInt(searchParams.get("limit")!, 10)
      : 30;
    const walletId = searchParams.get("walletId") || undefined;

    const history = await getAlertHistory(user.id, { limit, walletId });

    return NextResponse.json({
      success: true,
      history,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to fetch alert history.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
