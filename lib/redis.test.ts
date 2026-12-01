import { describe, it, expect, vi, beforeEach } from "vitest";
import type IORedis from "ioredis";
import { wrapIORedis, getRedis, resetRedisClientForTesting } from "./redis";

describe("Universal Redis Adapter (Managed Upstash + Self-Hosted IORedis)", () => {
  beforeEach(() => {
    resetRedisClientForTesting();
    vi.unstubAllEnvs();
  });

  it("wraps ioredis methods cleanly into SoltraceRedisClient interface", async () => {
    const mockIO = {
      ping: vi.fn().mockResolvedValue("PONG"),
      get: vi.fn().mockResolvedValue('{"score":80}'),
      set: vi.fn().mockResolvedValue("OK"),
      setex: vi.fn().mockResolvedValue("OK"),
      mget: vi.fn().mockResolvedValue(["120.5", null]),
      incr: vi.fn().mockResolvedValue(1),
      incrby: vi.fn().mockResolvedValue(30),
      expire: vi.fn().mockResolvedValue(1),
    } as unknown as IORedis;

    const wrapped = wrapIORedis(mockIO);

    expect(await wrapped.ping()).toBe("PONG");
    expect(await wrapped.get("k1")).toBe('{"score":80}');
    await wrapped.set("k2", 42, { ex: 60 });
    expect(mockIO.set).toHaveBeenCalledWith("k2", "42", "EX", 60);

    await wrapped.setex("price:SOL", 60, 150.25);
    expect(mockIO.setex).toHaveBeenCalledWith("price:SOL", 60, "150.25");

    expect(await wrapped.mget("price:SOL", "price:BONK")).toEqual(["120.5", null]);
    expect(await wrapped.incr("cnt")).toBe(1);
    expect(await wrapped.incrby("credits", 30)).toBe(30);
    expect(await wrapped.expire("cnt", 3600)).toBe(1);
  });

  it("returns null cleanly when neither Upstash REST nor REDIS_URL is set", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("REDIS_URL", "");
    expect(getRedis()).toBeNull();
  });

  it("initializes TCP adapter when only REDIS_URL is configured (self-hosted mode)", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("REDIS_URL", "redis://localhost:6379");

    const client = getRedis();
    expect(client).not.toBeNull();
    expect(typeof client?.setex).toBe("function");
    expect(typeof client?.mget).toBe("function");
  });
});
