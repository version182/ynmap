import crypto from 'node:crypto';
import { guardRequest } from './_guard.js';
import { getCache, setCache } from './_cache.js';
import { isInVietnam } from './_geo.js';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];
const HAZARDS_TTL_SEC = 1800;

function parseCoordsParam(raw) {
  const nums = String(raw || '').split(',').map((v) => Number(v.trim()));
  if (nums.length < 4 || nums.length % 2 !== 0 || nums.length > 120) {
    throw new Error('Invalid route coordinates');
  }
  const pairs = [];
  for (let i = 0; i < nums.length; i += 2) {
    const lat = nums[i];
    const lon = nums[i + 1];
    if (!isInVietnam(lat, lon)) throw new Error('Coordinates outside Vietnam');
    pairs.push(`${lat.toFixed(4)},${lon.toFixed(4)}`);
  }
  return pairs.join(',');
}

function buildHazardsQuery(coordsStr) {
  return `[out:json][timeout:15];(
    node["highway"="traffic_signals"](around:45,${coordsStr});
    node["highway"="speed_camera"](around:60,${coordsStr});
    node["railway"="level_crossing"](around:50,${coordsStr});
    node["traffic_calming"](around:40,${coordsStr});
    node["maxspeed"](around:45,${coordsStr});
    way["highway"]["maxspeed"](around:35,${coordsStr});
    nwr[~"^traffic_sign(:(forward|backward|left|right|both))?$"~"."](around:60,${coordsStr});
    node["highway"~"^(stop|give_way)$"](around:45,${coordsStr});
    node["enforcement"~"^(maxspeed|traffic_signals|red_light_camera)$"](around:65,${coordsStr});
    node["surveillance:type"="camera"]["surveillance:zone"="traffic"](around:65,${coordsStr});

  );out body center qt;`;
}

async function fetchMirror(endpoint, query, controller) {
  const timer = setTimeout(() => controller.abort(new Error('Timeout')), 12000);
  try {
    const res = await fetch(`${endpoint}?data=${encodeURIComponent(query)}`, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'VietnamFuelMapProxy/1.0' },
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.remark || !Array.isArray(json.elements)) throw new Error('Invalid Overpass payload');
    return json.elements;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  if (await guardRequest(req, res, {
    methods: ['GET'],
    limit: 20,
    windowMs: 60 * 1000,
    bucket: 'hazards'
  })) {
    return;
  }

  let coordsStr;
  try {
    coordsStr = parseCoordsParam(req.query?.coords);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: err.message });
  }

  const hash = crypto.createHash('sha256').update(coordsStr).digest('hex');
  const cacheKey = `cache:hazards:v4:${hash}`;
  const cached = await getCache(cacheKey, 600);
  if (cached) {
    res.setHeader('X-Cache', cached.source);
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
    return res.status(200).json({ elements: cached.data });
  }

  const query = buildHazardsQuery(coordsStr);
  const controllers = OVERPASS_ENDPOINTS.map(() => new AbortController());
  try {
    const elements = await Promise.any(
      OVERPASS_ENDPOINTS.map((ep, idx) =>
        fetchMirror(ep, query, controllers[idx]).then((data) => {
          controllers.forEach((c, i) => { if (i !== idx) c.abort(); });
          return data;
        })
      )
    );
    await setCache(cacheKey, elements, HAZARDS_TTL_SEC);
    res.setHeader('X-Cache', 'MISS');
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=3600');
    return res.status(200).json({ elements });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ elements: [], error: 'Không tải được dữ liệu biển báo giao thông' });
  }
}
