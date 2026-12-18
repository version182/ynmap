// Valhalla native shape strings encode latitude then longitude to six decimals.
function decode(shape){
  if(typeof shape!=='string')throw Error('Thiếu dữ liệu chia chặng');
  let i=0,lat=0,lon=0;
  const result=[];
  function read(){
    let value=0,shift=0,c;
    do{
      if(i>=shape.length||shift>30)throw Error('Dữ liệu chia chặng không hợp lệ');
      c=shape.charCodeAt(i++)-63;
      value|=(c&31)<<shift;
      shift+=5;
    }while(c>=32);
    return value&1?~(value>>>1):value>>>1;
  }
  while(i<shape.length){lat+=read();lon+=read();result.push([lat/1e6,lon/1e6])}
  return result;
}
export function km([a,b],[c,d]){
  return 111.195*Math.hypot(a-c,(b-d)*Math.cos((a+c)*Math.PI/360));
}
export function checkpoints(shape,from,to){
  const line=decode(shape);
  if(line.length<2||km(line[0],from)>2||km(line.at(-1),to)>2)throw Error('Không xác định được điểm chia chặng');
  const path=[from];
  let traveled=0;
  for(let i=1;i<line.length;i++){
    traveled+=km(line[i-1],line[i]);
    if(traveled>=165&&km(line[i],to)>12){
      path.push(line[i]);traveled=0;
    }
  }
  path.push(to);
  if(path.length<3)path.splice(1,0,line[Math.floor(line.length/2)]);
  if(path.length>22)throw Error('Hành trình quá dài, hãy chọn điểm trung gian');
  return path;
}

// Only scooter geometry is allowed in the final route. Never draw across a missing leg.
export function combine(parts,stationIndex=-1){
  const coordinates=[],steps=[];
  let distanceKm=0,durationMin=0,firstLeg;
  for(const [i,part] of parts.entries()){
    const points=part.geometry?.coordinates;
    if(!points||points.length<2)throw Error('Thiếu tọa độ chặng xe máy');
    const join=coordinates.at(-1);
    if(join&&km([join[1],join[0]],[points[0][1],points[0][0]])>.004)
      throw Error('Không nối được hai chặng xe máy. Hãy chọn điểm trung gian khác.');
    for(let j=i?1:0;j<points.length;j++)coordinates.push(points[j]);
    if(i&&i!==stationIndex&&steps.at(-1)?.maneuver?.type==='arrive')steps.pop();
    for(const step of part.steps){
      if(i&&i!==stationIndex&&step.maneuver?.type==='depart'){
        const last=steps.at(-1);
        if(last){
          last.distance=(last.distance||0)+(step.distance||0);
          last.duration=(last.duration||0)+(step.duration||0);
          continue;
        }
      }
      steps.push({...step});
    }
    distanceKm+=part.distanceKm;
    durationMin+=part.durationMin;
    if(i+1===stationIndex)firstLeg={distance:distanceKm*1000,duration:durationMin*60};
  }
  const leg={routeScore:parts.reduce((sum,p)=>sum+(p.routeScore??p.distanceKm),0),distanceKm,durationMin,steps,firstLeg:firstLeg||{distance:distanceKm*1000,duration:durationMin*60},
    geometry:{type:'LineString',coordinates},segments:parts.length};
  return {...leg,choices:[leg]};
}
