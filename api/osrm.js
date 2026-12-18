import {routeScore} from './_score.js';
import crypto from 'node:crypto';
import { guardRequest } from './_guard.js';
import { getCache, setCache } from './_cache.js';
import { isInVietnam } from './_geo.js';

const OSRM_BASE = 'https://router.project-osrm.org/route/v1/driving';
const OSRM_TTL_SEC = 900;

function parseAndValidateVietnamCoords(rawCoords) {
  if (!rawCoords || typeof rawCoords !== 'string') {
    throw new Error('Missing coords parameter');
  }
  const parts = rawCoords.split(';').map(s => s.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 6) {
    throw new Error('Coords must contain between 2 and 6 points');
  }

  const rounded = [];
  for (const pair of parts) {
    const [lonStr, latStr, extra] = pair.split(',');
    if (extra !== undefined) throw new Error('Invalid coordinate format');
    const lon = Number(lonStr);
    const lat = Number(latStr);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
      throw new Error('Coordinates must be valid numbers');
    }
    if (!isInVietnam(lat, lon)) {
      throw new Error('All route coordinates must be within Vietnam bounds');
    }
    rounded.push(`${lon.toFixed(6)},${lat.toFixed(6)}`);
  }
  return rounded.join(';');
}

export default async function handler(req, res) {
  if (await guardRequest(req, res, {
    methods: ['GET'],
    limit: 50,
    windowMs: 60 * 1000,
    bucket: 'osrm'
  })) {
    return;
  }

  const vehicle = req.query?.vehicle ?? 'car';
  if (!['car','scooter'].includes(vehicle)) return res.status(400).json({error:'Invalid vehicle'});
  let normalizedCoords;
  try {
    normalizedCoords = parseAndValidateVietnamCoords(req.query?.coords);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: err.message || 'Invalid coords' });
  }

  const overview = req.query?.overview === 'full' ? 'full' : 'false';
  const geometries = req.query?.geometries === 'geojson' ? 'geojson' : 'polyline';

  const steps = req.query?.steps === "true";
  const alternatives = req.query?.alternatives === 'true' && normalizedCoords.split(';').length === 2;
  const shape = req.query?.shape === 'true' && normalizedCoords.split(';').length === 3;
  const auto=vehicle==='car'&&alternatives&&req.query?.engine==='valhalla';
  const guide=vehicle==='scooter'&&req.query?.engine==='checkpoints'&&normalizedCoords.split(';').length===2;
  let avoid=[];
  if(vehicle==='scooter'&&!guide&&req.query?.avoid){
    try{
      const pairs=String(req.query.avoid).split(';');
      if(pairs.length>4)throw Error();
      avoid=pairs.map(pair=>{
        const [lon,lat]=parseAndValidateVietnamCoords(pair+';'+pair).split(';')[0].split(',').map(Number);
        return {lon,lat};
      });
    }catch{return res.status(400).json({error:'Invalid avoidance point'})}
  }
  const hash = crypto
    .createHash('sha256')
    .update(`${JSON.stringify(avoid)}|${guide}|${auto}|${vehicle}|${normalizedCoords}|${overview}|${geometries}|${alternatives}|${steps}|${shape}`)
    .digest('hex');
  const cacheKey = `cache:osrm:v5:${hash}`;

  const cached = await getCache(cacheKey, 180);
  if (cached) {
    res.setHeader('X-Cache', cached.source);
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=1800');
    return res.status(200).json(cached.data);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);

  try {
    let targetUrl = `${OSRM_BASE}/${normalizedCoords}?overview=${overview}&geometries=${geometries}&steps=${steps}&alternatives=${alternatives}${shape?'&continue_straight=true&waypoints=0;2':''}`;
    if (auto || vehicle === 'scooter') {
      const locations = normalizedCoords.split(';').map(pair => {
        const [lon, lat] = pair.split(',').map(Number);
        return {lat, lon};
      });
      const request = {
        locations, costing:'motor_scooter', format:'osrm', shape_format:'geojson',
        costing_options:{motor_scooter:{top_speed:50,use_primary:0.5}}
      };
      if(avoid.length)request.exclude_locations=avoid;
      if(auto){
        request.costing='auto';
        delete request.costing_options;
      }
      if(guide){
        // The guide is never navigated. Use it only to locate intermediate road points.
        request.costing='auto';
        delete request.format;
        request.shape_format='polyline6';
        request.directions_type='none';
        request.generalize=100;
        request.costing_options={auto:{use_highways:0,use_tolls:0}};
      }else if (alternatives) request.alternates = 2;
      const base = process.env.VALHALLA_URL || 'https://valhalla1.openstreetmap.de';
      targetUrl = base.replace(/\/$/,'') + '/route?json=' + encodeURIComponent(JSON.stringify(request));
    }
    const upstream = await fetch(targetUrl, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'YNMap/4.6 (+https://ynmap.vercel.app)'
      },
      signal: controller.signal
    });

    if(!upstream.ok && vehicle==='scooter' && upstream.status!==429){
      const failure=await upstream.json().catch(()=>({}));
      res.setHeader('Cache-Control','no-store');
      if(failure.code==='DistanceExceeded'||Number(failure.error_code)===154)
        return res.status(422).json({code:'DistanceExceeded'});
      if(['NoRoute','NoSegment','NoSuitableEdges'].includes(failure.code)||[170,171,442].includes(Number(failure.error_code)))
        return res.status(422).json({code:'NoRoute'});
      return res.status(502).json({error:'Scooter routing failed',upstream:upstream.status});
    }
    if (upstream.status === 429 || upstream.status >= 500) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(upstream.status === 429 ? 429 : 502).json({
        error: `Routing upstream busy (HTTP ${upstream.status})`
      });
    }
    if (!upstream.ok) {
      res.setHeader('Cache-Control', 'no-store');
      const failure=await upstream.json().catch(()=>({}));
      if(failure.code==='DistanceExceeded'||failure.error_code===154)
        return res.status(422).json({code:'DistanceExceeded'});
      return res.status(502).json({ error: `Routing upstream error (HTTP ${upstream.status})` });
    }

    const data = await upstream.json();
    if(guide){
      const shape=data.trip?.legs?.[0]?.shape;
      if(typeof shape!=='string')return res.status(502).json({error:'Missing guide'});
      const payload={shape};
      await setCache(cacheKey,payload,OSRM_TTL_SEC);
      return res.status(200).json(payload);
    }
    if (data.code === 'Ok' && Array.isArray(data.routes) && data.routes.length) {
      if(vehicle==='scooter'){
        for(const r of data.routes)for(const leg of r.legs||[])for(const step of leg.steps||[]){
          delete step.geometry;
          step.intersections=(step.intersections||[]).filter((x,i)=>i===0||x.lanes?.length);
        }
      }
      for(const r of data.routes) r.routeScore=routeScore(r.distance/1000,(r.legs||[]).flatMap(l=>l.steps||[]));
      await setCache(cacheKey, data, OSRM_TTL_SEC);
      res.setHeader('X-Cache', 'MISS');
      res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=1800');
    } else {
      res.setHeader('Cache-Control', 'no-store');
    }
    return res.status(200).json(data);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(504).json({
      error: 'Routing request failed or timed out',
      detail: err?.message || 'Unknown error'
    });
  } finally {
    clearTimeout(timer);
  }
}
