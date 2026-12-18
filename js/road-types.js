import {frames} from './sign-frames.js?v=9170';
import {signs} from './sign-data.js?v=9170';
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
  const code=raw.trim().replace(/^(VN|VI)[:.]/i,'').split(': ')[0]
    .replace(/^R\.413([i-p])$/i,'R.412$1').replace(/^(DP|IE|[IPWRS])(?=\d)/i,'$1.');
  if(/^(?:P\.)?131$|^no_parking$/i.test(code))return lookup.get('p.131a');
  if(/^no_stopping$/i.test(code))return lookup.get('p.130');
  if(code==='stop')return lookup.get('r.122');
  if(code==='give_way')return lookup.get('w.208');
  if(code==='maxheight')return lookup.get('p.117');
  const numeric=code.match(/^([1-4])\d\d[a-z]?$/i);
  const key=numeric?['','P','W','R','I'][numeric[1]]+'.'+code:code;
  return lookup.get(key.toLowerCase()) || byName.get(codes.get(code));
}
const legacy=new Map([...codes].filter(([key])=>lookup.has(key.toLowerCase())).map(([key,name])=>[name,key]));
for(const [name,code] of Object.entries({
 'Dừng lại':'R.122','Biển dừng lại':'R.122','Biển nhường đường':'W.208','Trường học':'W.225','Đường trơn':'W.222a',
 'Đường hẹp':'W.203a','Đi bên phải':'R.302a','Đi thẳng hoặc rẽ phải':'R.301f','Đi thẳng hoặc rẽ trái':'R.301g',
 'Phân làn':'R.411','Đường cao tốc':'I.437','Hết đường cao tốc':'IE.453c','Tốc độ tối thiểu':'R.306',
 'Hạn chế theo khung giờ':'S.508a','Đường một chiều':'I.407a','Gờ giảm tốc':'W.221b','Dốc nguy hiểm':'W.219'
}))legacy.set(name,code);
export function plate(item){
  const box=frames[item.code];
  const url='/icons/signs/'+item.file;
  if(!box)return '<img class="vn-sign plate" loading="lazy" alt="" src="'+url+'">';
  const [W,H,x,y,w,h]=box;
  return '<svg class="vn-sign plate" aria-hidden="true" viewBox="0 0 '+w+' '+h+'"><svg width="'+w+'" height="'+h+'" overflow="hidden"><image href="'+url+'" x="-'+x+'" y="-'+y+'" width="'+W+'" height="'+H+'"/></svg></svg>';
}
function signGraphic(h){
  const item=lookup.get(h.dimensionCode?.toLowerCase())||byLabel.get(h.label)||lookup.get(legacy.get(h.label)?.toLowerCase());
  if(!item)return '';
  const code=item.code;
  // Never promote example values in the standard to live limits.
  if(/^P\.(11[5-9]|12[01]|127)$/.test(code)){
    const n=h.rule?.limit??h.dimensionValue;
    const value=Number.isFinite(n)&&n>0&&n<1000?String(n).replace('.',','):'?';
    const unit=code==='P.127'?'':code==='P.115'||code==='P.116'?' t':' m';
    return '<svg class="vn-sign" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43" fill="white" stroke="#da071f" stroke-width="11"/><text x="50" y="61" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="32" fill="#111" textLength="60" lengthAdjust="spacingAndGlyphs">'+value+unit+'</text></svg>';
  }
  const sample=/^(IE\.|DP\.12|DP\.134|P\.(106b|127)|R\.(30[67]|E,|41)|W\.(219|220|239b)|I\.(41[4579]|422|44[01349])|S\.)/.test(code);
  return sample?'<span class="plate-sample">'+plate(item)+'</span>':plate(item);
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
  if(h.symbol&&signInfo(h.symbol))return plate(signInfo(h.symbol));
  if(h.curbCode)return signSvg(signInfo(h.curbCode));
  if(h.type==='restriction'){
    const arrow={no_left_turn:'M50 78V43H24M38 29L24 43L38 57',no_right_turn:'M50 78V43H76M62 29L76 43L62 57',no_u_turn:'M68 76V43A18 18 0 0 0 32 43V66M21 55L32 66L43 55',no_straight_on:'M50 77V23M34 39L50 23L66 39'};
    const d=arrow[h.kind]||arrow[h.kind?.replace('only_','no_')];
    if(!d)return '';
    const ban=h.kind.startsWith('no_');
    return '<svg class="vn-sign" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" stroke="'+(ban?'#df001c':'white')+'" stroke-width="9" fill="'+(ban?'white':'#0655c7')+'"/><path stroke="'+(ban?'#121826':'white')+'" stroke-width="9" fill="none" d="'+d+'"/>'+(ban?'<path stroke="#df001c" stroke-width="8" d="M19 19L81 81"/>':'')+'</svg>';
  }
  if(h.type==='maxspeed'){
    const n=h.speedLimit;
    if(!Number.isInteger(n)||n<1||n>140)return '';
    // Draw numerals as paths so map transforms and font loading cannot erase them.
    const digits=['M12 2Q2 2 2 21T12 40T22 21T12 2Z','M5 10L14 3V39','M2 11Q3 2 12 2Q22 2 22 12Q22 18 3 39H22','M3 7Q7 2 13 2Q22 2 21 12Q21 20 11 20Q22 20 22 30Q22 40 12 40Q5 40 2 35','M18 39V3L1 28H23','M21 3H5L3 20Q21 12 22 28Q22 40 12 40Q5 40 2 35','M20 5Q3 -6 2 25Q2 40 12 40Q22 40 22 29Q22 13 3 21','M2 3H22L7 39','M12 20C-2 20 -1 2 12 2C25 2 26 20 12 20C-2 20 -2 40 12 40C26 40 26 20 12 20Z','M4 37Q21 48 22 17Q22 2 12 2Q2 2 2 13Q2 29 21 21'];
    const text=String(n),scale=text.length===3?.74:1;
    const paths=[...text].map((digit,i)=>'<path transform="translate('+(i*31-(text.length-1)*15.5-12)+' -21)" d="'+digits[+digit]+'"/>').join('');
    return '<svg class="vn-sign speed-face" role="img" aria-label="'+text+' km/h" viewBox="0 0 100 100"><title>'+text+' km/h</title><circle cx="50" cy="50" r="44" fill="white" stroke="#df001c" stroke-width="10"/><g transform="translate(50 50) scale('+scale+')" fill="none" stroke="#10151c" stroke-width="5.5" stroke-linejoin="round" stroke-linecap="round">'+paths+'</g></svg>';
  }
  let face='';
  const code=h.code||byLabel.get(h.label)?.code||legacy.get(h.label);
  if(['P.131a','P.131b','P.131c'].includes(code)){
    const bars=code==='P.131b'?[50]:code==='P.131c'?[43,57]:[];
    face='<circle cx="50" cy="50" r="42" fill="#062797"/>'+bars.map(x=>'<path d="M'+x+' 22v56" stroke="white" stroke-width="8"/>').join('')+'<path d="M20 20L80 80" stroke="#e50021" stroke-width="9"/>';
  }
  else if(h.type==='ban' && (h.label==='Cấm dừng và đỗ xe'||h.label==='P.130 · Cấm dừng và đỗ xe'))
    face='<circle cx="50" cy="50" r="42" fill="#062797"/><path d="M20 20L80 80M20 80L80 20" stroke="#e50021" stroke-width="9"/>';
  else if(h.type==='ban' && (h.label==='Cấm sử dụng còi'||h.label==='P.128 · Cấm sử dụng còi'))
    face='<path fill="#111" d="M17 29Q30 43 45 43V52Q30 52 17 65Z"/><path d="M40 45H75C85 45 85 56 75 56H41C33 56 33 65 41 65H62Q72 65 72 56M40 51H84" stroke="#111" fill="none" stroke-width="4"/><path d="M20 20L80 80" stroke="#e50021" stroke-width="8"/>';
  else return signGraphic(h);
  return '<svg class="vn-sign" aria-hidden="true" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="white"/>'+face+'<circle cx="50" cy="50" r="43" fill="none" stroke="#e50021" stroke-width="10"/></svg>';
}
