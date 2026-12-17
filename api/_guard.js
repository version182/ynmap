const RATE_STORE = new Map();
const MAX_TRACKED_IPS = 1000;

function parseAllowedOrigins() {
  const raw = process.env.ALLOWED_ORIGINS || '';
  const list = raw
    .split(',')
    .map(s => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (process.env.VERCEL_URL) {
    list.push(`https://${process.env.VERCEL_URL}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    list.push(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }
  if (process.env.VERCEL_ENV !== 'production') {
    list.push('http://localhost:3000', 'http://127.0.0.1:3000');
  }
  return new Set(list);
}

function extractRequestOrigin(req) {
  const origin = req.headers.origin;
  if (origin && origin !== 'null') {
    return origin.replace(/\/+$/, '');
  }
  const referer = req.headers.referer;
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
}

function checkMemoryLimit(key, limit, windowMs) {
  const now = Date.now();
  if (RATE_STORE.size >= MAX_TRACKED_IPS) {
    for (const [k, list] of RATE_STORE.entries()) {
      const valid = list.filter(ts => now - ts < windowMs);
      if (valid.length === 0) RATE_STORE.delete(k);
      else RATE_STORE.set(k, valid);
    }
  }

  const history = (RATE_STORE.get(key) || []).filter(ts => now - ts < windowMs);
  if (history.length >= limit) {
    return { success: false, limit, remaining: 0, reset: history[0] + windowMs };
  }

  history.push(now);
  RATE_STORE.set(key, history);
  return {
    success: true,
    limit,
    remaining: Math.max(0, limit - history.length),
    reset: now + windowMs
  };
}

export async function guardRequest(req, res, options = {}) {
  const {
    methods = ['GET', 'POST'],
    limit = 30,
    windowMs = 60 * 1000,
    bucket = 'default'
  } = options;

  const allowedOrigins = parseAllowedOrigins();
  const reqOrigin = extractRequestOrigin(req);
  const isSameOriginSignal = req.headers['sec-fetch-site'] === 'same-origin';

  res.setHeader('Vary', 'Origin');

  const originAllowed = reqOrigin ? allowedOrigins.has(reqOrigin) : isSameOriginSignal;
  if (!originAllowed) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({ error: 'Forbidden: origin not allowed' });
    return true;
  }

  if (reqOrigin) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
  }
  res.setHeader('Access-Control-Allow-Methods', [...methods, 'OPTIONS'].join(', '));
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }

  if (!methods.includes(req.method)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(405).json({ error: 'Method not allowed' });
    return true;
  }

  const ip = getClientIp(req);
  const { success, limit: maxLimit, remaining, reset } = checkMemoryLimit(
    `${bucket}:${ip}`,
    limit,
    windowMs
  );

  res.setHeader('X-RateLimit-Limit', String(maxLimit));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, remaining)));
  res.setHeader('X-RateLimit-Backend', 'memory');

  if (!success) {
    const retryAfterSec = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.setHeader('Cache-Control', 'no-store');
    res.status(429).json({
      error: 'Too many requests',
      retryAfter: retryAfterSec
    });
    return true;
  }

  return false;
}
