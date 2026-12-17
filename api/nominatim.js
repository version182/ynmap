import crypto from 'node:crypto';
import { guardRequest } from './_guard.js';
import { getCache, setCache } from './_cache.js';
import { VN_BOUNDS, isInVietnam } from './_geo.js';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org/search';
const PHOTON_BASE = 'https://photon.komoot.io/api/';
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
  if (!raw || typeof raw !== 'string') return { viewbox: '', center: null };
  const nums = raw.split(',').map(v => Number(v.trim()));
  if (nums.length !== 4 || !nums.every(Number.isFinite)) return { viewbox: '', center: null };

  const rawWest = Math.min(nums[0], nums[2]);
  const rawEast = Math.max(nums[0], nums[2]);
  const rawSouth = Math.min(nums[1], nums[3]);
  const rawNorth = Math.max(nums[1], nums[3]);

  const west = Math.max(VN_BOUNDS.west, Math.min(VN_BOUNDS.east, rawWest));
  const east = Math.max(VN_BOUNDS.west, Math.min(VN_BOUNDS.east, rawEast));
  const south = Math.max(VN_BOUNDS.south, Math.min(VN_BOUNDS.north, rawSouth));
  const north = Math.max(VN_BOUNDS.south, Math.min(VN_BOUNDS.north, rawNorth));
  if (west >= east || south >= north) return { viewbox: '', center: null };

  const snapDown = (v) => Math.floor(v / VIEWBOX_GRID_STEP) * VIEWBOX_GRID_STEP;
  const snapUp = (v) => Math.ceil(v / VIEWBOX_GRID_STEP) * VIEWBOX_GRID_STEP;

  const sWest = Math.max(VN_BOUNDS.west, snapDown(west));
  const sEast = Math.min(VN_BOUNDS.east, snapUp(east));
  const sSouth = Math.max(VN_BOUNDS.south, snapDown(south));
  const sNorth = Math.min(VN_BOUNDS.north, snapUp(north));

  return {
    viewbox: `${sWest.toFixed(1)},${sNorth.toFixed(1)},${sEast.toFixed(1)},${sSouth.toFixed(1)}`,
    center: { lat: (sSouth + sNorth) / 2, lon: (sWest + sEast) / 2 }
  };
}

function buildFallbackQueries(query) {
  const list = [query];
  // 1. Bỏ số 0 ở đầu số nhà: "02 thanh sơn" -> "2 thanh sơn"
  const noLeadingZero = query.replace(/^0+(\d)/, '$1');
  if (noLeadingZero !== query) list.push(noLeadingZero);

  // 2. Bỏ hẳn số nhà ở đầu: "02 thanh sơn" -> "thanh sơn"
  const withoutHouseNo = query.replace(/^\d+[a-zA-Z]?(?:\/\d+[a-zA-Z]?)?\s+/, '').trim();
  if (withoutHouseNo.length >= 2 && !list.includes(withoutHouseNo)) {
    list.push(withoutHouseNo);
  }
  return list;
}

function pruneNominatimItem(item) {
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

function prunePhotonFeature(feature) {
  const coords = feature?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lon = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!isInVietnam(lat, lon)) return null;

  const p = feature.properties || {};
  const mainName = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || 'Địa điểm';
  const parts = [
    p.name,
    [p.housenumber, p.street].filter(Boolean).join(' '),
    p.district || p.locality,
    p.city || p.county,
    p.state
  ].filter(Boolean);

  return {
    place_id: `photon-${p.osm_id || `${lat}-${lon}`}`,
    name: mainName,
    display_name: [...new Set(parts)].join(', '),
    lat: lat.toFixed(6),
    lon: lon.toFixed(6),
    type: p.osm_value || '',
    category: p.osm_key || ''
  };
}

async function fetchNominatim(q, limit, viewbox, userAgent) {
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    countrycodes: 'vn',
    limit: String(limit),
    'accept-language': 'vi',
    q
  });
  if (viewbox) params.set('viewbox', viewbox);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${NOMINATIM_BASE}?${params.toString()}`, {
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'vi,en;q=0.8',
        'User-Agent': userAgent
      },
      signal: controller.signal
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data.map(pruneNominatimItem).filter(Boolean) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPhoton(q, limit, center) {
  const params = new URLSearchParams({
    q,
    limit: String(limit),
    bbox: `${VN_BOUNDS.west},${VN_BOUNDS.south},${VN_BOUNDS.east},${VN_BOUNDS.north}`
  });
  if (center) {
    params.set('lat', center.lat.toFixed(3));
    params.set('lon', center.lon.toFixed(3));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${PHOTON_BASE}?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (!res.ok) return [];
    const data = await res.json();
    const features = Array.isArray(data?.features) ? data.features : [];
    return features.map(prunePhotonFeature).filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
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
  const { viewbox, center } = normalizeViewbox(req.query?.viewbox);

  const cacheIdentity = `${queryText.toLowerCase()}|${limit}|${viewbox}`;
  const hash = crypto.createHash('sha256').update(cacheIdentity).digest('hex');
  const cacheKey = `cache:nominatim:v2:${hash}`;

  const cached = await getCache(cacheKey, 600);
  if (cached) {
    res.setHeader('X-Cache', cached.source);
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json(cached.data);
  }

  const userAgent =
    process.env.NOMINATIM_USER_AGENT ||
    `VietnamFuelMap/1.0 (+https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'localhost'})`;

  const candidates = buildFallbackQueries(queryText);
  let items = [];

  // 1. Thử Nominatim với cụm gốc, sau đó bỏ số 0 đầu / bỏ số nhà nếu cần
  for (const q of candidates) {
    items = await fetchNominatim(q, limit, viewbox, userAgent);
    if (items.length) break;
  }

  // 2. Nếu Nominatim vẫn trống hoặc lỗi -> dự phòng sang Photon (OSM autocomplete)
  if (!items.length) {
    for (const q of candidates) {
      items = await fetchPhoton(q, limit, center);
      if (items.length) break;
    }
  }

  const ttl = items.length ? NOMINATIM_TTL_SEC : 600;
  await setCache(cacheKey, items, ttl);

  res.setHeader('X-Cache', 'MISS');
  res.setHeader(
    'Cache-Control',
    items.length
      ? 'public, s-maxage=3600, stale-while-revalidate=86400'
      : 'public, s-maxage=300, stale-while-revalidate=900'
  );
  return res.status(200).json(items);
}
