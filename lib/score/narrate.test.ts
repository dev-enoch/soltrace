import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  POST,
  generateDeterministicNarration,
} from "@/app/api/narrate/route";

describe("Narrate API & Fallback Generator", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("generateDeterministicNarration", () => {
    it("generates structured commentary from drivers and subscores", () => {
      const narration = generateDeterministicNarration({
        total: 75,
        band: "B",
        subscores: {
          concentration: 60,
          liquidity: 90,
          composition: 80,
          quality: 85,
          stability: 70,
        },
        drivers: [
          {
            impact: "negative",
            message: "Top asset represents 45% of portfolio value.",
            category: "concentration",
          },
          {
            impact: "positive",
            message: "Strong liquidity across Raydium and Orca pools.",
            category: "liquidity",
          },
        ],
      });

      expect(narration).toContain("Wallet scores 75/100 in Risk Band B.");
      expect(narration).toContain("Top asset represents 45% of portfolio value.");
      expect(narration).toContain("concentration (60/100)");
      expect(narration).toContain("liquidity remains strongest (90/100)");
    });

    it("handles empty drivers cleanly", () => {
      const narration = generateDeterministicNarration({
        total: 50,
        band: "C",
      });

      expect(narration).toContain("Wallet scores 50/100 in Risk Band C.");
      expect(narration.length).toBeGreaterThan(20);
    });
  });

  describe("POST route handler", () => {
    it("returns 400 on invalid json body", async () => {
      const req = new Request("http://localhost:3000/api/narrate", {
        method: "POST",
        body: "invalid-json",
      });

      const res = await POST(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe("Invalid JSON request body");
    });

    it("returns 200 with deterministic fallback when GEMINI_API_KEY is empty", async () => {
      const originalKey = process.env.GEMINI_API_KEY;
      delete process.env.GEMINI_API_KEY;

      const req = new Request("http://localhost:3000/api/narrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
          total: 82,
          band: "B",
          subscores: {
            concentration: 75,
            liquidity: 90,
            composition: 80,
            quality: 85,
            stability: 80,
          },
          drivers: [
            {
              impact: "positive",
              message: "Balanced allocation across native SOL and USDC.",
              category: "composition",
            },
          ],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.fallback).toBe(true);
      expect(json.model).toBe("deterministic-fallback");
      expect(json.narration).toContain("Wallet scores 82/100 in Risk Band B.");
      expect(json.generatedAt).toBeDefined();

      if (originalKey !== undefined) {
        process.env.GEMINI_API_KEY = originalKey;
      }
    });
  });
});
