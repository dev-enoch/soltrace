import { NextResponse } from "next/server";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const cookieHeader = request.headers.get("cookie") || "";
  const match = cookieHeader.match(new RegExp(`(?:^|; )${SESSION_COOKIE_NAME}=([^;]*)`));
  const token = match ? decodeURIComponent(match[1]) : null;

  const user = await getSessionUser(token);

  if (!user) {
    return NextResponse.json({
      authenticated: false,
      user: null,
    });
  }

  const watchedCount = await prisma.watchedWallet.count({
    where: { userId: user.id },
  });

  return NextResponse.json({
    authenticated: true,
    user: {
      id: user.id,
      email: user.email,
      plan: user.plan,
      telegram: user.telegram,
      telegramChatId: user.telegramChatId,
      watchedCount,
      createdAt: user.createdAt.toISOString(),
    },
  });
}
