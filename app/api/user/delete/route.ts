import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest, SESSION_COOKIE_NAME } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

async function handleDeleteAccount(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required to delete account." },
      { status: 401 }
    );
  }

  try {
    await prisma.$transaction(async (tx) => {
      if (user.email) {
        await tx.magicLinkToken.deleteMany({
          where: { email: user.email },
        });
      }
      // Cascades to Session, WatchedWallet, AlertRule -> AlertEvent.
      // Wallet.ownerId is configured with onDelete: SetNull.
      await tx.user.delete({
        where: { id: user.id },
      });
    });

    const response = NextResponse.json({
      success: true,
      deletedUserId: user.id,
    });

    response.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });

    return response;
  } catch (err: unknown) {
    console.error("[user/delete] Account deletion failed:", err);
    return NextResponse.json(
      { error: "Failed to delete account." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  return handleDeleteAccount(request);
}

export async function POST(request: NextRequest) {
  return handleDeleteAccount(request);
}
