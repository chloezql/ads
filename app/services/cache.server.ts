import { createClient, type RedisClientType } from "redis";
import crypto from "crypto";
import prisma from "~/db.server";
import type { UserContext } from "./context.server";
import { generateContextCacheKey } from "./context.server";

let redisClient: RedisClientType | null = null;
let redisAvailable = false;

/**
 * Initialize Redis client (falls back to DB if Redis unavailable)
 */
async function getRedisClient(): Promise<RedisClientType | null> {
  if (redisClient) {
    return redisAvailable ? redisClient : null;
  }

  if (!process.env.REDIS_URL) {
    return null;
  }

  try {
    redisClient = createClient({
      url: process.env.REDIS_URL,
    });

    redisClient.on("error", (err) => {
      console.error("Redis error:", err);
      redisAvailable = false;
    });

    redisClient.on("connect", () => {
      console.log("Redis connected");
      redisAvailable = true;
    });

    await redisClient.connect();
    redisAvailable = true;
    return redisClient;
  } catch (error) {
    console.warn("Redis not available, falling back to DB cache:", error);
    redisAvailable = false;
    return null;
  }
}

/**
 * Generate a hash key from context parameters
 * Uses the new context-aware cache key generation
 */
export function generateContextHash(context: UserContext, productId: string): string {
  const cacheKeyString = generateContextCacheKey(context, productId);
  return crypto.createHash("md5").update(cacheKeyString).digest("hex");
}

/**
 * Legacy function for simple context hash (backward compatible)
 */
export function generateSimpleContextHash(params: {
  productId: string;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
}): string {
  // Extract domain from referrer for better cache hits
  let referrerDomain = "";
  if (params.referrer) {
    try {
      const url = new URL(params.referrer);
      referrerDomain = url.hostname.replace("www.", "");
    } catch {
      // Invalid URL
    }
  }

  const normalized = JSON.stringify({
    p: params.productId,
    r: referrerDomain, // Domain only, not full URL
    s: params.utmSource || "",
    c: params.utmCampaign || "",
    ct: params.utmContent || "",
    // Note: removed utm_medium as it doesn't affect scene generation
  });

  return crypto.createHash("md5").update(normalized).digest("hex");
}

const CACHE_TTL_SECONDS = 3600; // 1 hour

export interface CachedImage {
  imageUrl: string;
  prompt: string;
  createdAt: number;
  context?: {
    timeOfDay?: string;
    season?: string;
    weather?: string;
  };
}

/**
 * Get cached generated image
 */
export async function getCachedImage(
  productId: string,
  contextHash: string
): Promise<CachedImage | null> {
  const redis = await getRedisClient();
  const cacheKey = `img:${productId}:${contextHash}`;

  // Try Redis first
  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as CachedImage;
      }
    } catch (error) {
      console.error("Redis get error:", error);
    }
  }

  // Fallback to DB cache
  try {
    const dbCached = await prisma.generatedImage.findUnique({
      where: {
        productId_contextHash: {
          productId,
          contextHash,
        },
      },
    });

    if (dbCached && dbCached.expiresAt > new Date()) {
      return {
        imageUrl: dbCached.imageUrl,
        prompt: dbCached.prompt,
        createdAt: dbCached.createdAt.getTime(),
      };
    }
  } catch (error) {
    console.error("DB cache get error:", error);
  }

  return null;
}

/**
 * Cache a generated image
 */
export async function setCachedImage(
  productId: string,
  contextHash: string,
  image: CachedImage
): Promise<void> {
  const redis = await getRedisClient();
  const cacheKey = `img:${productId}:${contextHash}`;

  // Try Redis first
  if (redis) {
    try {
      await redis.setEx(cacheKey, CACHE_TTL_SECONDS, JSON.stringify(image));
    } catch (error) {
      console.error("Redis set error:", error);
    }
  }

  // Also store in DB for persistence
  try {
    const expiresAt = new Date(Date.now() + CACHE_TTL_SECONDS * 1000);
    
    await prisma.generatedImage.upsert({
      where: {
        productId_contextHash: {
          productId,
          contextHash,
        },
      },
      update: {
        imageUrl: image.imageUrl,
        prompt: image.prompt,
        expiresAt,
      },
      create: {
        productId,
        contextHash,
        imageUrl: image.imageUrl,
        prompt: image.prompt,
        expiresAt,
      },
    });
  } catch (error) {
    console.error("DB cache set error:", error);
  }
}

/**
 * Clean up expired cache entries
 */
export async function cleanupExpiredCache(): Promise<number> {
  try {
    const result = await prisma.generatedImage.deleteMany({
      where: {
        expiresAt: {
          lt: new Date(),
        },
      },
    });
    return result.count;
  } catch (error) {
    console.error("Cache cleanup error:", error);
    return 0;
  }
}

/**
 * Get cache statistics
 */
export async function getCacheStats(): Promise<{
  totalCached: number;
  expiredCount: number;
  hitsByContext: Record<string, number>;
}> {
  try {
    const [totalCached, expiredCount] = await Promise.all([
      prisma.generatedImage.count(),
      prisma.generatedImage.count({
        where: {
          expiresAt: { lt: new Date() },
        },
      }),
    ]);

    return {
      totalCached,
      expiredCount,
      hitsByContext: {}, // Could implement context grouping
    };
  } catch (error) {
    console.error("Cache stats error:", error);
    return {
      totalCached: 0,
      expiredCount: 0,
      hitsByContext: {},
    };
  }
}
