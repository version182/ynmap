import crypto from 'node:crypto';
import { guardRequest } from './_guard.js';
import { getCache, setCache } from './_cache.js';
import { VN_BOUNDS, isInVietnam } from './_geo.js';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_TTL_SEC = 24 * 60 * 60;
const VIEWBOX_GRID_STEP = 0.2;

function normalizeQueryText(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  if (cleaned.length < 2 || cleaned.length > 120) {
    throw new Error('Query length must be between 2 and 120 characters');
  }
  return cleaned;
}

function normalizeLimit(raw) {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return 6;
  return Math.min(8, Math.max(1, n));
}

function normalizeViewbox(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const nums = raw.split(',').map(v => Number(v.trim()));
  if (nums.length !== 4 || !nums.every(Number.isFinite)) return '';

  const rawWest = Math.min(nums[0], nums[2]);
  const rawEast = Math.max(nums[0], nums[2]);
  const rawSouth = Math.min(nums[1], nums[3]);
  const rawNorth = Math.max(nums[1], nums[3]);

  const west = Math.max(VN_BOUNDS.west, Math.min(VN_BOUNDS.east, rawWest));
  const east = Math.max(VN_BOUNDS.west, Math.min(VN_BOUNDS.east, rawEast));
  const south = Math.max(VN_BOUNDS.south, Math.min(VN_BOUNDS.north, rawSouth));
  const north = Math.max(VN_BOUNDS.south, Math.min(VN_BOUNDS.north, rawNorth));
  if (west >= east || south >= north) return '';

  const snapDown = (v) => Math.floor(v / VIEWBOX_GRID_STEP) * VIEWBOX_GRID_STEP;
  const snapUp = (v) => Math.ceil(v / VIEWBOX_GRID_STEP) * VIEWBOX_GRID_STEP;

  const sWest = Math.max(VN_BOUNDS.west, snapDown(west)).toFixed(1);
  const sEast = Math.min(VN_BOUNDS.east, snapUp(east)).toFixed(1);
  const sSouth = Math.max(VN_BOUNDS.south, snapDown(south)).toFixed(1);
  const sNorth = Math.min(VN_BOUNDS.north, snapUp(north)).toFixed(1);

  return `${sWest},${sNorth},${sEast},${sSouth}`;
}

function prunePlaceItem(item) {
  const lat = Number(item?.lat);
  const lon = Number(item?.lon);
  if (!isInVietnam(lat, lon)) return null;

  return {
    place_id: item.place_id,
    name: item.name || item.display_name?.split(',')[0]?.trim() || 'Địa điểm',
    display_name: item.display_name || '',
    lat: lat.toFixed(6),
    lon: lon.toFixed(6),
    type: item.type || '',
    category: item.category || ''
  };
}

export default async function handler(req, res) {
  if (await guardRequest(req, res, {
    methods: ['GET'],
    limit: 30,
    windowMs: 60 * 1000,
    bucket: 'nominatim'
  })) {
    return;
  }

  let queryText;
  try {
    queryText = normalizeQueryText(req.query?.q);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: err.message });
  }

  const limit = normalizeLimit(req.query?.limit);
  const viewbox = normalizeViewbox(req.query?.viewbox);

  const cacheIdentity = `${queryText.toLowerCase()}|${limit}|${viewbox}`;
  const hash = crypto.createHash('sha256').update(cacheIdentity).digest('hex');
  const cacheKey = `cache:nominatim:v1:${hash}`;

  const cached = await getCache(cacheKey, 600);
  if (cached) {
    res.setHeader('X-Cache', cached.source);
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json(cached.data);
  }

  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    countrycodes: 'vn',
    limit: String(limit),
    'accept-language': 'vi',
    q: queryText
  });
  if (viewbox) params.set('viewbox', viewbox);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const userAgent =
      process.env.NOMINATIM_USER_AGENT ||
      `VietnamFuelMap/1.0 (+https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'localhost'})`;

    const upstream = await fetch(`${NOMINATIM_BASE}?${params.toString()}`, {
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'vi,en;q=0.8',
        'User-Agent': userAgent
      },
      signal: controller.signal
    });

    if (upstream.status === 429 || upstream.status >= 500) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(upstream.status === 429 ? 429 : 502).json({
        error: `Nominatim upstream busy (HTTP ${upstream.status})`
      });
    }
    if (!upstream.ok) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(502).json({ error: `Nominatim upstream error (HTTP ${upstream.status})` });
    }

    const rawItems = await upstream.json();
    if (!Array.isArray(rawItems)) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(502).json({ error: 'Invalid response from Nominatim' });
    }

    const items = rawItems.map(prunePlaceItem).filter(Boolean);
    const ttl = items.length ? NOMINATIM_TTL_SEC : 900;
    await setCache(cacheKey, items, ttl);

    res.setHeader('X-Cache', 'MISS');
    res.setHeader(
      'Cache-Control',
      items.length
        ? 'public, s-maxage=3600, stale-while-revalidate=86400'
        : 'public, s-maxage=300, stale-while-revalidate=900'
    );
    return res.status(200).json(items);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(504).json({
      error: 'Nominatim request failed or timed out',
      detail: err?.message || 'Unknown error'
    });
  } finally {
    clearTimeout(timer);
  }
}
