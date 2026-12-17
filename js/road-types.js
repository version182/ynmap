import {signs} from './sign-data.js?v=910';
// Metadata for user pins and explicitly tagged OSM features.
const groups=[
 ['Camera','traffic_camera','📷',250,['Camera giao thông','Camera giám sát xử phạt','Camera vượt đèn đỏ','Camera nhận diện biển số','Camera giám sát làn đường','Camera tốc độ trung bình']],
 ['Camera','speed_camera','📷',320,['Camera tốc độ']],
 ['Đèn tín hiệu','traffic_signals','🚦',160,['Đèn giao thông','Đèn cho người đi bộ','Đèn cảnh báo đường sắt']],
 ['Biển cấm','ban','⊘',160,['Cấm đi ngược chiều','Cấm rẽ trái','Cấm rẽ phải','Cấm quay đầu','Cấm ô tô','Cấm xe máy','Cấm xe tải','Cấm vượt','Cấm sử dụng còi','Cấm dừng và đỗ xe','Cấm đỗ xe','Giới hạn tải trọng','Giới hạn chiều cao','Hạn chế theo khung giờ']],
 ['Tốc độ tối đa','maxspeed','',180,[20,30,40,50,60,70,80,90,100,110,120]],
 ['Cảnh báo','warning','!',180,['Đường cong nguy hiểm','Giao với đường ưu tiên','Trường học','Người đi bộ','Công trường','Đường trơn','Đường hẹp','Dốc nguy hiểm','Gờ giảm tốc','Giao cắt đường sắt','Đi chậm']],
 ['Hiệu lệnh','mandatory','➜',130,['Hướng đi bắt buộc','Đi bên phải','Đi thẳng hoặc rẽ phải','Đi thẳng hoặc rẽ trái','Phân làn','Tốc độ tối thiểu']],
 ['Chỉ dẫn','info','i',140,['Đường một chiều','Bắt đầu khu dân cư','Hết khu dân cư','Đường cao tốc','Hết đường cao tốc','Lối sang đường']],
 ['Ưu tiên','stop','🛑',120,['Dừng lại']],['Ưu tiên','yield','▽',120,['Nhường đường']]
];
export const catalog=groups.flatMap(([group,type,icon,alertMeters,items])=>items.map(item=>{
  const speedLimit=typeof item==='number'?item:null;
  const label=speedLimit?'Tốc độ tối đa '+item+' km/h':item;
  return {group,type,icon:icon||String(item),label,speedLimit,alertMeters,speech:'Phía trước có '+label+'.'};
}));
const byName=new Map(catalog.map(item=>[item.label,item]));
const codes=new Map(Object.entries({
 '102':'Cấm đi ngược chiều','P.102':'Cấm đi ngược chiều','P.103a':'Cấm ô tô',
 'P.104':'Cấm xe máy','P.106a':'Cấm xe tải','P.115':'Giới hạn tải trọng','P.117':'Giới hạn chiều cao',
 'P.123a':'Cấm rẽ trái','P.123b':'Cấm rẽ phải','P.124a':'Cấm quay đầu','P.125':'Cấm vượt',
 'P.128':'Cấm sử dụng còi','P.130':'Cấm dừng và đỗ xe','P.131a':'Cấm đỗ xe','W.208':'Nhường đường','W.210':'Giao cắt đường sắt',
 'W.221b':'Gờ giảm tốc','W.227':'Công trường','W.245a':'Đi chậm','W.224':'Người đi bộ',
 'R.420':'Bắt đầu khu dân cư','R.421':'Hết khu dân cư','I.423b':'Lối sang đường',
 'Go straight/ Turn right':'Đi thẳng hoặc rẽ phải','Go straight/ Turn left':'Đi thẳng hoặc rẽ trái',
 'maxheight':'Giới hạn chiều cao','Đi chậm':'Đi chậm'
}));
const families={
  P:['Biển cấm','ban','⊘'],W:['Nguy hiểm và cảnh báo','warning','⚠'],
  R:['Hiệu lệnh','mandatory','➜'],I:['Chỉ dẫn','info','ℹ'],
  S:['Biển phụ','info','▤'],IE:['Cao tốc','info','↗']
};
families.DP=families.P;
const lookup=new Map(),byLabel=new Map();
export const book=signs.map(([code,name,file])=>{
  const [group,type,icon]=families[code.split('.')[0]];
  const item={code,name,file,group,type:code==='R.122'?'stop':type,icon,label:code+' · '+name,
    speech:'Phía trước có biển '+name+'.',alertMeters:code.startsWith('IE.')?350:160};
  lookup.set(code.toLowerCase(),item);
  byLabel.set(item.label,item);
  return item;
}).sort((a,b)=>a.code.localeCompare(b.code,'vi',{numeric:true}));
catalog.push(...book);
export function signInfo(raw){
  const code=raw.trim().replace(/^(VN|VI):/i,'').split(': ')[0]
    .replace(/^R\.413([i-p])$/i,'R.412$1').replace(/^(DP|IE|[IPWRS])(?=\d)/i,'$1.');
  const numeric=code.match(/^([1-4])\d\d[a-z]?$/i);
  const key=numeric?['','P','W','R','I'][numeric[1]]+'.'+code:code;
  return lookup.get(key.toLowerCase()) || byName.get(codes.get(code));
}
const single=new Set(book.filter(h=>book.filter(b=>b.file===h.file).length===1).map(h=>h.code));
function signGraphic(h){
  const item=byLabel.get(h.label);
  if(!item)return '';
  // Keep example limits, dimensions, lane assignments and grouped plates off the live map.
  if(single.has(item.code) && /^(P\.10|P\.11[0-4]|P\.12[568]|P\.13[026-9]|P\.140|W\.2(?!19|20|38)|R\.(122|303|304|305|309)|I\.4(25|26|27|29|30|31|32|34|35|36|37|39|46))/.test(item.code))
    return '<img class="vn-sign" alt="" src="./icons/signs/'+item.file+'">';
  return '<span class="sign-code sc-'+item.type+'">'+item.code+'</span>';
}
export function pinSelector(){
  const select=document.createElement('select');
  select.setAttribute('aria-label','Loại cảnh báo cá nhân');
  select.style.cssText='width:100%;padding:7px;font:inherit;border-radius:8px';
  const headings=new Map();
  catalog.forEach((item,i)=>{
    if(!headings.has(item.group)){
      const group=document.createElement('optgroup');
      group.label=item.group;
      headings.set(item.group,group);
      select.append(group);
    }
    headings.get(item.group).append(new Option(item.label,String(i)));
  });
  return select;
}

export function signSvg(h){
  if(h.approximate && Number.isInteger(h.speedLimit))return '<span class="sign-code">OSM '+h.speedLimit+'</span>';
  let face='';
  if(h.type==='maxspeed' && Number.isInteger(h.speedLimit) && h.speedLimit>0 && h.speedLimit<=140)
    face='<text x="50" y="69" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="'+(h.speedLimit>=100?40:54)+'" fill="#10151c">'+h.speedLimit+'</text>';
  else if(h.type==='ban' && (h.label==='Cấm dừng và đỗ xe'||h.label==='P.130 · Cấm dừng và đỗ xe'))
    face='<circle cx="50" cy="50" r="42" fill="#062797"/><path d="M20 20L80 80M20 80L80 20" stroke="#e50021" stroke-width="9"/>';
  else if(h.type==='ban' && (h.label==='Cấm sử dụng còi'||h.label==='P.128 · Cấm sử dụng còi'))
    face='<path fill="#111" d="M17 29Q30 43 45 43V52Q30 52 17 65Z"/><path d="M40 45H75C85 45 85 56 75 56H41C33 56 33 65 41 65H62Q72 65 72 56M40 51H84" stroke="#111" fill="none" stroke-width="4"/><path d="M20 20L80 80" stroke="#e50021" stroke-width="8"/>';
  else return signGraphic(h);
  return '<svg class="vn-sign" aria-hidden="true" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="white"/>'+face+'<circle cx="50" cy="50" r="43" fill="none" stroke="#e50021" stroke-width="10"/></svg>';
}
