import { gzipSync, gunzipSync } from 'node:zlib';
import { getRedisClient } from './_redis.js';

const L1_CACHE = new Map();
const MAX_L1_ENTRIES = 100;
const MAX_REDIS_PAYLOAD_BYTES = 750 * 1024;
const GZ_PREFIX = 'gz:';

function getL1(key) {
  const entry = L1_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    L1_CACHE.delete(key);
    return null;
  }
  return entry.data;
}

function setL1(key, data, ttlSec) {
  if (L1_CACHE.size >= MAX_L1_ENTRIES) {
    const oldestKey = L1_CACHE.keys().next().value;
    if (oldestKey) L1_CACHE.delete(oldestKey);
  }
  L1_CACHE.set(key, {
    data,
    expiresAt: Date.now() + ttlSec * 1000
  });
}

function encodePayload(data) {
  const json = JSON.stringify(data);
  const compressed = gzipSync(Buffer.from(json, 'utf8')).toString('base64');
  return `${GZ_PREFIX}${compressed}`;
}

function decodePayload(raw) {
  if (typeof raw === 'string' && raw.startsWith(GZ_PREFIX)) {
    const buf = Buffer.from(raw.slice(GZ_PREFIX.length), 'base64');
    return JSON.parse(gunzipSync(buf).toString('utf8'));
  }
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

export async function getCache(key, l1TtlSec = 300) {
  const l1Hit = getL1(key);
  if (l1Hit !== null) {
    return { data: l1Hit, source: 'HIT-L1' };
  }

  const redis = getRedisClient();
  if (!redis) return null;

  try {
    const raw = await redis.get(key);
    if (raw == null) return null;
    const data = decodePayload(raw);
    setL1(key, data, l1TtlSec);
    return { data, source: 'HIT-REDIS' };
  } catch (err) {
    console.error(`[cache] Redis GET error (${key}):`, err?.message || err);
    return null;
  }
}

export async function setCache(key, data, ttlSec) {
  setL1(key, data, Math.min(ttlSec, 300));

  const redis = getRedisClient();
  if (!redis) return;

  try {
    const encoded = encodePayload(data);
    if (Buffer.byteLength(encoded, 'utf8') > MAX_REDIS_PAYLOAD_BYTES) {
      return;
    }
    await redis.set(key, encoded, { ex: ttlSec });
  } catch (err) {
    console.error(`[cache] Redis SET error (${key}):`, err?.message || err);
  }
}
