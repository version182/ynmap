import {inflateRawSync} from 'node:zlib';

// Read only traffic layers when the server supports byte ranges.
export async function extract(url) {
  let full, size;
  async function read(start,end) {
    if(full) return full.subarray(start,end);
    const res=await fetch(url,{headers:{Range:'bytes='+start+'-'+(end-1),'Accept-Encoding':'identity'},signal:AbortSignal.timeout(600000)});
    if(!res.ok) throw Error('Geofabrik HTTP '+res.status);
    url=res.url || url;
    const data=Buffer.from(await res.arrayBuffer());
    if(res.status===200){
      full=data;
      size=data.length;
      return full.subarray(start,end);
    }
    const range=res.headers.get('content-range');
    if(!range?.startsWith('bytes '+start+'-') || data.length!==end-start) throw Error('Invalid ZIP range');
    size=Number(range.split('/')[1]);
    return data;
  }
  await read(0,4);
  const tail=await read(Math.max(0,size-65557),size);
  const index=tail.lastIndexOf(Buffer.from('504b0506','hex'));
  if(index<0) throw Error('Invalid ZIP');
  const offset=tail.readUInt32LE(index+16);
  const directory=await read(offset,offset+tail.readUInt32LE(index+12));
  const files=new Map();
  for(let i=0;i+46<=directory.length;){
    if(directory.readUInt32LE(i)!==0x02014b50) throw Error('Invalid ZIP directory');
    const n=directory.readUInt16LE(i+28);
    const name=directory.toString('utf8',i+46,i+46+n);
    if(/traffic(_a)?_free_\d+\.(shp|dbf)$/i.test(name)){
      files.set(name,{pos:directory.readUInt32LE(i+42),length:directory.readUInt32LE(i+20),method:directory.readUInt16LE(i+10)});
    }
    i+=46+n+directory.readUInt16LE(i+30)+directory.readUInt16LE(i+32);
  }
  async function unpack(name){
    const {pos,length,method}=files.get(name);
    const header=await read(pos,pos+30);
    const start=pos+30+header.readUInt16LE(26)+header.readUInt16LE(28);
    const data=await read(start,start+length);
    return method===8?inflateRawSync(data):data;
  }
  const stations=[];
  for(const name of files.keys()){
    if(!name.endsWith('.dbf')) continue;
    const db=await unpack(name);
    const shp=await unpack(name.replace(/dbf$/,'shp'));
    const width=db.readUInt16LE(10), header=db.readUInt16LE(8);
    const fields={};
    for(let i=32,p=1;i+32<=header;i+=32){
      const key=db.toString('ascii',i,i+11).split('\0')[0].toLowerCase();
      fields[key]=[p,p+=db[i+16]];
    }
    let pos=100;
    for(let i=0;i<db.readUInt32LE(4);i++){
      const row=db.subarray(header+i*width,header+(i+1)*width);
      const get=k=>fields[k]?row.subarray(...fields[k]).toString().trim():'';
      const base=pos+8;
      pos=base+2*shp.readUInt32BE(pos+4);
      if(row[0]===42 || get('fclass')!=='fuel') continue;
      const type=shp.readUInt32LE(base);
      if(type!==1 && type!==5) continue;
      const x=k=>shp.readDoubleLE(base+4+k*8);
      const lon=type===1?x(0):(x(0)+x(2))/2;
      const lat=type===1?x(1):(x(1)+x(3))/2;
      stations.push({type:type===1?'node':'way',id:get('osm_id')||i,lat,lon,tags:{name:get('name'),amenity:'fuel'}});
    }
  }
  return stations;
}
