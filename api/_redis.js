import { Redis } from '@upstash/redis';

let redisClient = null;

export function getRedisClient() {
  if (redisClient) return redisClient;
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return null;
  }
  redisClient = Redis.fromEnv();
  return redisClient;
}
