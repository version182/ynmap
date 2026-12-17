import { guardRequest } from './_guard.js';
import { isInVietnam } from './_geo.js';

export default async function handler(req, res) {
  if (await guardRequest(req, res, {
    methods: ['GET'],
    limit: 30,
    windowMs: 60 * 1000,
    bucket: 'speedlimit'
  })) {
    return;
  }

  const key = process.env.GOONG_API_KEY;
  if (!key) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ configured: false, maxSpeed: null });
  }

  const lat = Number(req.query?.lat);
  const lon = Number(req.query?.lon);
  const bearing = req.query?.bearing !== undefined ? Number(req.query.bearing) : null;
  if (!isInVietnam(lat, lon)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: 'Coordinates outside Vietnam' });
  }

  const url = new URL('https://speedlimit.goong.io/api/v1/speedlimit');
  url.searchParams.set('lat', lat.toFixed(6));
  url.searchParams.set('lon', lon.toFixed(6));
  if (Number.isFinite(bearing)) url.searchParams.set('bearing', bearing.toFixed(2));
  url.searchParams.set('api_key', key);

  try {
    const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return res.status(502).json({ configured: true, maxSpeed: null });
    const data = await r.json();
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({
      configured: true,
      maxSpeed: Number.isFinite(Number(data?.max_speed)) ? Number(data.max_speed) : null,
      reverseSpeed: Number.isFinite(Number(data?.re_speed)) ? Number(data.re_speed) : null,
      road: data?.name || ''
    });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ configured: true, maxSpeed: null });
  }
}
