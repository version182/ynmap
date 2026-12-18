import {guardRequest} from './_guard.js';
import {isInVietnam} from './_geo.js';

export function direction(tags,vehicle){
  const keys=[vehicle,'motor_vehicle','vehicle','access'];
  if(Object.keys(tags).some(k=>k.includes('conditional')||k.startsWith('oneway:lanes')))return null;
  const access=keys.map(k=>tags[k]).find(v=>v!=null);
  if(access && !['yes','designated','permissive'].includes(access))return null;
  if(keys.some(k=>tags[k+':forward']||tags[k+':backward']))return null;
  const value=[vehicle,'motor_vehicle','vehicle'].map(k=>tags['oneway:'+k]).find(v=>v!=null)??tags.oneway;
  if(['yes','true','1'].includes(value))return 1;
  if(value==='-1')return -1;
  if(['no','false','0'].includes(value))return 0;
  return null;
}

export function roads(elements){
  const result=[];
  for(const {id,tags,geometry} of elements){
    if(!tags||tags.area==='yes'||!Array.isArray(geometry))continue;
    const car=direction(tags,'motorcar'),bike=direction(tags,'motorcycle');
    let line=[];
    const flush=()=>{
      if(line.length>1)result.push({id,car,bike,line});
      line=[];
    };
    for(const p of geometry){
      if(Number.isFinite(p?.lon)&&Number.isFinite(p.lat))line.push([p.lon,p.lat]);
      else flush();
    }
    flush();
  }
  return result;
}

export default async function handler(req,res){
  if(await guardRequest(req,res,{methods:['GET'],limit:40,windowMs:60000,bucket:'directions'}))return;
  const x=Number(req.query?.x),y=Number(req.query?.y);
  if(!Number.isInteger(x)||!Number.isInteger(y)||!isInVietnam(y/100,x/100))return res.status(400).json({error:'Invalid cell'});
  const bbox=[y-.5,x-.5,y+1.5,x+1.5].map(n=>(n/100).toFixed(3)).join(',');
  const query='[out:json][timeout:8];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|track)(_link)?$"]('+bbox+');out geom('+bbox+') qt;';
  for(const host of ['overpass-api.de','overpass.private.coffee']){
    try{
      const r=await fetch('https://'+host+'/api/interpreter?data='+encodeURIComponent(query),{signal:AbortSignal.timeout(9000)});
      if(!r.ok)continue;
      const body=await r.json();
      if(body.remark||!Array.isArray(body.elements))continue;
      const data=roads(body.elements);
      res.setHeader('Cache-Control','public, max-age=300, s-maxage=21600');
      return res.status(200).json(data);
    }catch{}
  }
  return res.status(503).json({error:'Chưa tải được chiều đường'});
}
