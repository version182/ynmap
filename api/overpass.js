import crypto from 'node:crypto';
import { guardRequest } from './_guard.js';
import { getCache, setCache } from './_cache.js';
import { isInVietnam, validateAndSnapBbox, MAX_AROUND_RADIUS_M } from './_geo.js';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];
const OVERPASS_TTL_SEC = 1800;

const BBOX_REGEX = /\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/g;
const AROUND_REGEX = /\(\s*around\s*:\s*(\d+(?:\.\d+)?)\s*,([^)]+)\)/gi;

function normalizeAndValidateOverpassQuery(rawQuery) {
  let query = String(rawQuery || '').replace(/\s+/g, ' ').trim();
  if (!query || query.length > 8000) {
    throw new Error('Invalid or missing Overpass query');
  }
  if (!/amenity\s*=\s*["']?fuel["']?/i.test(query)) {
    throw new Error('Only amenity=fuel queries are allowed');
  }

  let bboxCount = 0;
  let aroundCount = 0;

  query = query.replace(AROUND_REGEX, (_, radiusStr, coordsStr) => {
    const radius = Number(radiusStr);
    if (!Number.isFinite(radius) || radius <= 0 || radius > MAX_AROUND_RADIUS_M) {
      throw new Error(`Invalid around radius (must be 1..${MAX_AROUND_RADIUS_M} m)`);
    }

    const nums = coordsStr.split(',').map(v => Number(v.trim()));
    if (nums.length < 2 || nums.length % 2 !== 0 || nums.length > 400) {
      throw new Error('Invalid coordinate pairs in around clause');
    }

    const normalizedPairs = [];
    for (let i = 0; i < nums.length; i += 2) {
      const lat = nums[i];
      const lon = nums[i + 1];
      if (!isInVietnam(lat, lon)) {
        throw new Error('Route coordinates must be within Vietnam bounds');
      }
      normalizedPairs.push(`${lat.toFixed(3)},${lon.toFixed(3)}`);
    }

    aroundCount++;
    const snappedRadius = Math.min(MAX_AROUND_RADIUS_M, Math.ceil(radius / 50) * 50);
    return `(around:${snappedRadius},${normalizedPairs.join(',')})`;
  });

  query = query.replace(BBOX_REGEX, (_, s, w, n, e) => {
    const snapped = validateAndSnapBbox(Number(s), Number(w), Number(n), Number(e));
    bboxCount++;
    return `(${snapped.south},${snapped.west},${snapped.north},${snapped.east})`;
  });

  if (bboxCount === 0 && aroundCount === 0) {
    throw new Error('Query must include a valid Vietnam bbox or around filter');
  }

  return {
    query,
    mode: aroundCount > 0 ? 'route-around' : 'bbox-grid'
  };
}

async function fetchFromMirror(endpoint, query, timeoutMs, controller) {
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'User-Agent': 'VietnamFuelMapProxy/1.0'
      },
      body: new URLSearchParams({ data: query }),
      signal: controller.signal
    });

    if (res.status === 429 || res.status >= 500) {
      throw new Error(`Mirror ${endpoint} busy (HTTP ${res.status})`);
    }
    if (!res.ok) {
      throw new Error(`Mirror ${endpoint} error (HTTP ${res.status})`);
    }

    const json = await res.json();
    if (!Array.isArray(json.elements)) {
      throw new Error(`Mirror ${endpoint} missing elements array`);
    }
    return { elements: json.elements };
  } finally {
    clearTimeout(timer);
  }
}

async function queryMirrorsRace(query, timeoutMs = 11000) {
  const controllers = OVERPASS_ENDPOINTS.map(() => new AbortController());
  const tasks = OVERPASS_ENDPOINTS.map((endpoint, idx) =>
    fetchFromMirror(endpoint, query, timeoutMs, controllers[idx]).then(result => {
      controllers.forEach((ctrl, i) => {
        if (i !== idx) ctrl.abort();
      });
      return result;
    })
  );

  try {
    return await Promise.any(tasks);
  } catch (aggErr) {
    const firstMsg = aggErr?.errors?.[0]?.message || aggErr?.message || 'All mirrors failed';
    throw new Error(firstMsg);
  }
}

export default async function handler(req, res) {
  if (await guardRequest(req, res, {
    methods: ['GET', 'POST'],
    limit: 20,
    windowMs: 60 * 1000,
    bucket: 'overpass'
  })) {
    return;
  }

  let rawQuery = '';
  if (req.method === 'GET') {
    rawQuery = req.query?.q || req.query?.data || '';
  } else if (typeof req.body === 'string') {
    const trimmed = req.body.trim();
    if (trimmed.startsWith('{')) {
      try {
        rawQuery = JSON.parse(trimmed)?.query || '';
      } catch {
        rawQuery = '';
      }
    } else {
      const params = new URLSearchParams(trimmed);
      rawQuery = params.get('data') || params.get('query') || '';
    }
  } else if (req.body && typeof req.body === 'object') {
    rawQuery = req.body.query || req.body.data || '';
  }

  let normalized;
  try {
    normalized = normalizeAndValidateOverpassQuery(rawQuery);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: err.message || 'Invalid Overpass query' });
  }

  const hash = crypto.createHash('sha256').update(normalized.query).digest('hex');
  const cacheKey = `cache:overpass:v2:${hash}`;
  res.setHeader('X-Query-Mode', normalized.mode);

  const cached = await getCache(cacheKey, 300);
  if (cached) {
    res.setHeader('X-Cache', cached.source);
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
    return res.status(200).json(cached.data);
  }

  try {
    const payload = await queryMirrorsRace(normalized.query, 11000);
    await setCache(cacheKey, payload, OVERPASS_TTL_SEC);
    res.setHeader('X-Cache', 'MISS');
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
    return res.status(200).json(payload);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({
      error: 'All Overpass mirrors failed',
      detail: err?.message || 'Unknown error'
    });
  }
}
