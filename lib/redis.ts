import { Redis } from "@upstash/redis";
import IORedis from "ioredis";

export interface SoltraceRedisClient {
  ping(): Promise<string>;
  get<T = string>(key: string): Promise<T | null>;
  set(key: string, value: string | number, opts?: { ex?: number }): Promise<unknown>;
  setex(key: string, seconds: number, value: string | number): Promise<unknown>;
  mget<T = Array<string | number | null>>(...keys: string[]): Promise<T>;
  incr(key: string): Promise<number>;
  incrby(key: string, increment: number): Promise<number>;
  expire(key: string, seconds: number): Promise<number | boolean>;
}

/**
 * Wraps an ioredis TCP client in the minimal Upstash-compatible interface
 * so self-hosted Redis (`REDIS_URL=redis://...`) works identically to Upstash REST.
 */
export function wrapIORedis(client: IORedis): SoltraceRedisClient {
  return {
    async ping() {
      return client.ping();
    },
    async get<T = string>(key: string): Promise<T | null> {
      const val = await client.get(key);
      return (val as T | null) ?? null;
    },
    async set(key: string, value: string | number, opts?: { ex?: number }) {
      const serialized = typeof value === "string" ? value : String(value);
      if (opts?.ex && opts.ex > 0) {
        return client.set(key, serialized, "EX", opts.ex);
      }
      return client.set(key, serialized);
    },
    async setex(key: string, seconds: number, value: string | number) {
      const serialized = typeof value === "string" ? value : String(value);
      return client.setex(key, seconds, serialized);
    },
    async mget<T = Array<string | number | null>>(...keys: string[]): Promise<T> {
      if (!keys.length) return [] as unknown as T;
      const values = await client.mget(...keys);
      return values as unknown as T;
    },
    async incr(key: string) {
      return client.incr(key);
    },
    async incrby(key: string, increment: number) {
      return client.incrby(key, increment);
    },
    async expire(key: string, seconds: number) {
      return client.expire(key, seconds);
    },
  };
}

let redisClient: SoltraceRedisClient | null = null;

/**
 * Universal Redis client singleton.
 * Priority:
 * 1. Upstash REST (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) for serverless edge/Vercel
 * 2. Direct TCP (`REDIS_URL=redis://...` or `rediss://...`) via ioredis for self-hosted Docker/VPS
 * Gracefully returns null if unconfigured in local development/testing.
 */
export function getRedis(): SoltraceRedisClient | null {
  if (redisClient) return redisClient;

  const restUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const restToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (restUrl && restToken) {
    redisClient = new Redis({ url: restUrl, token: restToken }) as unknown as SoltraceRedisClient;
    return redisClient;
  }

  const tcpUrl = process.env.REDIS_URL?.trim();
  if (tcpUrl && (tcpUrl.startsWith("redis://") || tcpUrl.startsWith("rediss://"))) {
    try {
      const ioClient = new IORedis(tcpUrl, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: false,
        lazyConnect: true,
        tls: tcpUrl.startsWith("rediss://") ? {} : undefined,
      });
      // Prevent unhandled error crashes if Redis restarts
      ioClient.on("error", () => {});
      redisClient = wrapIORedis(ioClient);
      return redisClient;
    } catch {
      return null;
    }
  }

  return null;
}

export function resetRedisClientForTesting(): void {
  redisClient = null;
}
