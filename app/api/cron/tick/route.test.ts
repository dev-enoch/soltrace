import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/alerts/scheduler", () => ({
  runWatchlistSchedulerCycle: vi.fn().mockResolvedValue({
    dueWalletsCount: 1,
    refreshedWalletsCount: 1,
    evaluatedRulesCount: 2,
    triggeredAlertsCount: 0,
    enqueuedDeliveriesCount: 0,
    errors: [],
  }),
}));

vi.mock("@/lib/alerts/digest", () => ({
  isMondayDigestWindow: vi.fn().mockReturnValue(false),
  runWeeklyDigestCycle: vi.fn().mockResolvedValue({
    processed: 1,
    sent: 1,
    skipped: 0,
    errors: 0,
  }),
}));

import { GET, POST } from "./route";

describe("Serverless Cron Tick Endpoint (/api/cron/tick)", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 503 when CRON_SECRET is unconfigured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const req = new NextRequest("http://localhost:3000/api/cron/tick");
    const res = await GET(req);
    expect(res.status).toBe(503);
  });

  it("rejects unauthorized or mismatched Bearer tokens with 401", async () => {
    vi.stubEnv("CRON_SECRET", "super-secret-cron-key");
    const req = new NextRequest("http://localhost:3000/api/cron/tick", {
      headers: { authorization: "Bearer wrong-key" },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("executes watchlist scheduler when authorized via Bearer secret", async () => {
    vi.stubEnv("CRON_SECRET", "super-secret-cron-key");
    const req = new NextRequest("http://localhost:3000/api/cron/tick?forceDigest=true", {
      method: "POST",
      headers: { authorization: "Bearer super-secret-cron-key" },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.scheduler.refreshedWalletsCount).toBe(1);
    expect(json.digest.sent).toBe(1);
  });
});
