const MEMORY_CACHE = new Map();
const MAX_ENTRIES = 150;

export async function getCache(key) {
  const entry = MEMORY_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    MEMORY_CACHE.delete(key);
    return null;
  }
  return { data: entry.data, source: 'HIT-MEMORY' };
}

export async function setCache(key, data, ttlSec = 300) {
  if (MEMORY_CACHE.size >= MAX_ENTRIES) {
    const oldestKey = MEMORY_CACHE.keys().next().value;
    if (oldestKey) MEMORY_CACHE.delete(oldestKey);
  }
  MEMORY_CACHE.set(key, {
    data,
    expiresAt: Date.now() + ttlSec * 1000
  });
}
