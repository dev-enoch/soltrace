import { NextResponse } from "next/server";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  getWatchedWallets,
  addWalletToWatchlist,
  WatchlistLimitError,
} from "@/lib/watchlist";

export const runtime = "nodejs";

function getSessionToken(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie") || "";
  const match = cookieHeader.match(new RegExp(`(?:^|; )${SESSION_COOKIE_NAME}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export async function GET(request: Request) {
  const token = getSessionToken(request);
  const user = await getSessionUser(token);

  if (!user) {
    return NextResponse.json(
      { error: "Authentication required to access watchlist." },
      { status: 401 }
    );
  }

  try {
    const data = await getWatchedWallets(user.id);
    return NextResponse.json(data);
  } catch (err: unknown) {
    console.error("[watchlist] GET failed:", err);
    return NextResponse.json(
      { error: "Failed to load watchlist." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const token = getSessionToken(request);
  const user = await getSessionUser(token);

  if (!user) {
    return NextResponse.json(
      { error: "Authentication required to add wallets to watchlist." },
      { status: 401 }
    );
  }

  let body: { address?: string; label?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const { address, label } = body;
  if (!address) {
    return NextResponse.json(
      { error: "Wallet address is required." },
      { status: 400 }
    );
  }

  try {
    const item = await addWalletToWatchlist(user.id, address, label);
    return NextResponse.json({ success: true, wallet: item }, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof WatchlistLimitError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 403 }
      );
    }

    const message = err instanceof Error ? err.message : "Failed to add wallet.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
