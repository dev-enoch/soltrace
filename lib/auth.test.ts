import { describe, it, expect, afterAll } from "vitest";
import {
  hashToken,
  generateSecureToken,
  createMagicLinkToken,
  verifyMagicLinkToken,
  createSession,
  getSessionUser,
  destroySession,
} from "./auth";
import { prisma } from "./prisma";

describe("Stage 4 Authentication & Session System", () => {
  const getUniqueEmail = () =>
    `test_auth_${Date.now()}_${Math.floor(Math.random() * 100000)}@example.com`;

  afterAll(async () => {
    try {
      await prisma.user.deleteMany({
        where: { email: { contains: "test_auth_" } },
      });
      await prisma.magicLinkToken.deleteMany({
        where: { email: { contains: "test_auth_" } },
      });
    } catch {
      // Ignore cleanup error if already removed
    }
  });

  describe("Token hashing and generation", () => {
    it("generates 64-character hex tokens", () => {
      const token1 = generateSecureToken();
      const token2 = generateSecureToken();
      expect(token1).toHaveLength(64);
      expect(token2).toHaveLength(64);
      expect(token1).not.toBe(token2);
    });

    it("hashes tokens deterministically with SHA-256", () => {
      const token = "my-sample-token-12345";
      const hash1 = hashToken(token);
      const hash2 = hashToken(token);
      expect(hash1).toHaveLength(64);
      expect(hash1).toBe(hash2);
      expect(hashToken("different-token")).not.toBe(hash1);
    });
  });

  describe("Magic Link lifecycle", () => {
    it("creates a single-use token and verifies successfully", async () => {
      const email = getUniqueEmail();
      const rawToken = await createMagicLinkToken(email);
      expect(rawToken).toHaveLength(64);

      // Verify token
      const result = await verifyMagicLinkToken(rawToken);
      expect(result).not.toBeNull();
      expect(result?.email).toBe(email);
      expect(result?.user.id).toBeDefined();
      expect(result?.user.plan).toBe("FREE");

      // Verify single-use enforcement: second verification must fail
      const repeatVerify = await verifyMagicLinkToken(rawToken);
      expect(repeatVerify).toBeNull();
    });

    it("rejects invalid or tampered tokens", async () => {
      const email = getUniqueEmail();
      await createMagicLinkToken(email);
      const invalid = await verifyMagicLinkToken("fake_tampered_token_xyz");
      expect(invalid).toBeNull();
    });

    it("rejects expired tokens", async () => {
      const email = getUniqueEmail();
      const rawToken = await createMagicLinkToken(email);
      const tokenHash = hashToken(rawToken);

      // Artificially expire the token in DB
      await prisma.magicLinkToken.update({
        where: { tokenHash },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      const result = await verifyMagicLinkToken(rawToken);
      expect(result).toBeNull();
    });
  });

  describe("Session lifecycle", () => {
    it("creates, validates, and destroys a 30-day session", async () => {
      const email = getUniqueEmail();
      const user = await prisma.user.create({
        data: { email },
      });

      // Create session
      const { token, expiresAt } = await createSession(user.id);
      expect(token).toHaveLength(64);
      expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60 * 1000);

      // Resolve user from session token
      const resolvedUser = await getSessionUser(token);
      expect(resolvedUser).not.toBeNull();
      expect(resolvedUser?.id).toBe(user.id);
      expect(resolvedUser?.email).toBe(email);

      // Destroy session
      await destroySession(token);
      const afterDestroy = await getSessionUser(token);
      expect(afterDestroy).toBeNull();
    });

    it("returns null for non-existent session token", async () => {
      const user = await getSessionUser("non_existent_token_abc");
      expect(user).toBeNull();
    });
  });
});
