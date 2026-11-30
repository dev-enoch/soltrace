import { NextResponse } from "next/server";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { removeWalletFromWatchlist } from "@/lib/watchlist";

export const runtime = "nodejs";

function getSessionToken(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie") || "";
  const match = cookieHeader.match(new RegExp(`(?:^|; )${SESSION_COOKIE_NAME}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const token = getSessionToken(request);
  const user = await getSessionUser(token);

  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { id } = await params;
  if (!id) {
    return NextResponse.json(
      { error: "Target ID or address is required." },
      { status: 400 }
    );
  }

  try {
    const success = await removeWalletFromWatchlist(user.id, id);
    if (!success) {
      return NextResponse.json(
        { error: "Watched wallet not found or already removed." },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, message: "Wallet removed from watchlist." });
  } catch (err: unknown) {
    console.error("[watchlist] DELETE failed:", err);
    return NextResponse.json(
      { error: "Failed to remove wallet from watchlist." },
      { status: 500 }
    );
  }
}
