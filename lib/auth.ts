import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { User, Plan } from "@prisma/client";

export const SESSION_COOKIE_NAME = "soltrace_session";
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const MAGIC_LINK_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Deterministically computes SHA-256 hex digest of a sensitive token
 * so plain tokens are never stored at rest in the database.
 */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Generates a cryptographically secure random token (64 hex characters)
 */
export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export const generateToken = generateSecureToken;

/**
 * Extracts session token from cookie header
 */
export function extractSessionToken(cookieHeader?: string | null): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp(`(?:^|; )${SESSION_COOKIE_NAME}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Creates a single-use, 15-minute magic link token for the given email.
 * Stores the SHA-256 hash in PostgreSQL and returns the raw plain token.
 */
export async function createMagicLinkToken(email: string): Promise<string> {
  const normalizedEmail = email.trim().toLowerCase();
  const rawToken = generateSecureToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + MAGIC_LINK_EXPIRY_MS);

  // Invalidate any existing unused tokens for this email
  await prisma.magicLinkToken.deleteMany({
    where: {
      email: normalizedEmail,
      usedAt: null,
    },
  });

  await prisma.magicLinkToken.create({
    data: {
      email: normalizedEmail,
      tokenHash,
      expiresAt,
    },
  });

  return rawToken;
}

/**
 * Verifies a magic link token. If valid and not expired, marks it as used,
 * ensures a User record exists, and returns the User.
 */
export async function verifyMagicLinkToken(
  rawToken: string
): Promise<{ user: User; email: string } | null> {
  if (!rawToken || typeof rawToken !== "string") {
    return null;
  }

  const tokenHash = hashToken(rawToken.trim());
  const now = new Date();

  // Atomically claim the token if not already used and not expired
  const claimResult = await prisma.magicLinkToken.updateMany({
    where: {
      tokenHash,
      usedAt: null,
      expiresAt: { gt: now },
    },
    data: { usedAt: now },
  });

  if (claimResult.count === 0) {
    return null;
  }

  const record = await prisma.magicLinkToken.findUnique({
    where: { tokenHash },
  });

  if (!record) {
    return null;
  }

  // Find or create User
  const user = await prisma.user.upsert({
    where: { email: record.email },
    create: {
      email: record.email,
      plan: Plan.FREE,
    },
    update: {},
  });

  return { user, email: record.email };
}

/**
 * Creates a 30-day session for a user in PostgreSQL and returns the session token.
 */
export async function createSession(userId: string): Promise<{
  token: string;
  expiresAt: Date;
}> {
  const token = generateSecureToken();
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

  await prisma.session.create({
    data: {
      userId,
      token,
      expiresAt,
    },
  });

  return { token, expiresAt };
}

/**
 * Resolves an active, non-expired session from a session token.
 */
export async function getSessionUser(
  token: string | null | undefined
): Promise<User | null> {
  if (!token) return null;

  try {
    const session = await prisma.session.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!session) return null;

    if (session.expiresAt < new Date()) {
      // Clean up expired session asynchronously
      prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      return null;
    }

    return session.user;
  } catch {
    return null;
  }
}

/**
 * Extracts session token from incoming HTTP Request cookie header.
 */
export function getSessionTokenFromRequest(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie") || "";
  const match = cookieHeader.match(new RegExp(`(?:^|; )${SESSION_COOKIE_NAME}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Convenience helper resolving session user directly from an HTTP Request.
 */
export async function getUserFromRequest(request: Request): Promise<User | null> {
  const token = getSessionTokenFromRequest(request);
  return getSessionUser(token);
}

/**
 * Destroys a session on logout.
 */
export async function destroySession(token: string | null | undefined): Promise<void> {
  if (!token) return;
  try {
    await prisma.session.deleteMany({
      where: { token },
    });
  } catch {
    // Ignore if session already gone
  }
}

/**
 * Associates a Telegram chat ID with an existing user via a deep-link link token.
 */
export async function linkTelegramChat(
  userId: string,
  telegramChatId: string,
  telegramUsername?: string
): Promise<User | null> {
  try {
    return await prisma.user.update({
      where: { id: userId },
      data: {
        telegramChatId,
        telegram: telegramUsername || undefined,
      },
    });
  } catch (err) {
    console.error("[auth] Failed to link Telegram chat:", err);
    return null;
  }
}

// Aliases for convenience across tests and consumer handlers
export const createMagicLink = async (email: string) => {
  const rawToken = await createMagicLinkToken(email);
  return {
    rawToken,
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + MAGIC_LINK_EXPIRY_MS),
  };
};

export const verifyMagicLink = async (rawToken: string) => {
  const res = await verifyMagicLinkToken(rawToken);
  if (!res) return null;
  const session = await createSession(res.user.id);
  return {
    user: res.user,
    email: res.email,
    sessionToken: session.token,
    expiresAt: session.expiresAt,
  };
};

export const deleteSession = destroySession;
