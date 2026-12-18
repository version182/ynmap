import {holiday,measures} from './profile.js?v=9110';
const days=['Su','Mo','Tu','We','Th','Fr','Sa'];
const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
// Local weekly wall time in Vietnam, independent of browser time zone.
export function active(spec,epoch=Date.now()){
  if(!spec)return true;
  const d=new Date(epoch+7*3600000);
  const day=d.getUTCDay(),now=d.getUTCHours()*60+d.getUTCMinutes();
  const inverse=spec.startsWith('!');
  let match=false;
  for(const part of spec.replace(/^!/,'').split(';')){
    const block=part.trim();
    if(block==='PH off'){if(holiday(d))return false;continue}
    const [times,week,extra]=block.split(/\s+/).reverse();
    const date=block.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{2}) ([^ ]+)$/);
    if(date||week==='PH'){
      for(const span of times.split(',')){
        if(!/^\d\d:\d\d-\d\d:\d\d$/.test(span))return false;
        const [a,b]=span.split('-').map(minutes);
        const start=new Date(d.getTime()-(a>b&&now<b?86400000:0));
        const inRange=a<b?now>=a&&now<b:now>=a||now<b;
        const applies=date?start.getUTCMonth()==='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').indexOf(date[1])&&start.getUTCDate()===+date[2]:holiday(start);
        if(inRange&&applies)match=true;
      }
      continue;
    }
    if(extra||!times)return false;
    const validDays=new Set();
    for(const range of (week||'Su-Sa').split(',')){
      const [a,b=a,...rest]=range.split('-');
      if(rest.length||!days.includes(a)||!days.includes(b))return false;
      for(let n=days.indexOf(a);;n=(n+1)%7){
        validDays.add(n);
        if(days[n]===b)break;
      }
    }
    for(const span of times.split(',')){
      if(!/^(?:[01]\d|2[0-3]):[0-5]\d-(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(span))return false;
      const [a,b]=span.split('-').map(minutes);
      if(a===b)return false;
      if(a<b)match ||= validDays.has(day)&&a<=now&&now<b;
      else match ||= (validDays.has(day)&&now>=a)||(validDays.has((day+6)%7)&&now<b);
    }
  }
  return inverse?!match:match;
}
export function vietnamese(spec){
  return spec.replace('PH off','Trừ ngày lễ').replace('PH','Ngày lễ').replace(/^!/,'Ngoài ').replace(/Su|Mo|Tu|We|Th|Fr|Sa/g,d=>['CN','T2','T3','T4','T5','T6','T7'][days.indexOf(d)]);
}
export const headings=['Bắc','Đông Bắc','Đông','Đông Nam','Nam','Tây Nam','Tây','Tây Bắc'];
const codes={
 'P.115':[3,'any','maxweight'],'P.116':[3,'any','maxaxleload'],'P.117':[3,'any','maxheight'],
 'P.118':[3,'any','maxwidth'],'P.119':[3,'any','maxlength'],
 'P.101':[3,'any'],'P.102':[3,'any'],'P.103a':[1,'any'],'P.103b':[1,'right'],'P.103c':[1,'left'],
 'P.104':[2,'any'],'P.105':[3,'any'],'P.123a':[3,'left'],'P.123b':[3,'right'],
 'P.124a':[3,'back'],'P.124b':[1,'back'],'P.124c':[3,'left back'],'P.124d':[3,'right back'],
 'P.124e':[1,'left back'],'P.124f':[1,'right back'],'P.136':[3,'straight'],
 'P.137':[3,'left right'],'P.138':[3,'left straight'],'P.139':[3,'right straight']
};
export function validatePin(h){
  const rule=h?.rule,base=codes[rule?.code];
  if(!Array.isArray(base)||!h.label?.startsWith?.(rule.code+' · ')||![1,2,3].includes(rule.mask)||
     (rule.mask&base[0])!==rule.mask||!Number.isInteger(rule.heading)||rule.heading<0||rule.heading>7||
     typeof rule.spec!=='string'||rule.spec.length>64)return null;
  if(!/^(?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su))* )?(?:[01]\d|2[0-3]):[0-5]\d-(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(rule.spec.replace(/; PH off$/,'').replace(/^PH /,'')))return null;
  if(base[2]&&!(Number.isFinite(rule.limit)&&rule.limit>0&&rule.limit<1000))return null;
  return {...(base[2]?{field:base[2],limit:rule.limit}:{}),code:rule.code,mask:rule.mask,heading:rule.heading,spec:rule.spec,turns:base[1]};
}
export function configurePin(item,save){
  if(!item.code){
    const alias={'Cấm đi ngược chiều':'P.102','Cấm ô tô':'P.103a','Cấm xe máy':'P.104','Cấm rẽ trái':'P.123a','Cấm rẽ phải':'P.123b','Cấm quay đầu':'P.124a'}[item.label];
    if(alias)item={...item,code:alias,label:alias+' · '+item.label};
  }
  const base=codes[item.code];
  if(!base)return save(item);
  const dialog=document.createElement('dialog');
  dialog.className='pin-rule';
  dialog.innerHTML=`<form><h3></h3><p>Chỉ áp dụng khi đã xác minh vị trí trên đường hoặc tâm nút giao và chiều xe đến.</p>
  <label>Chiều xe chạy khi đến biển<select name="heading"><option value="">Chỉ cảnh báo, chưa rõ hướng</option></select></label>
  <label>Áp dụng cho<select name="vehicle"></select></label>
  <label>Biển phụ ngày lễ<select name="holiday"><option value="">Theo lịch tuần</option><option value="off">Trừ ngày lễ</option><option value="only">Chỉ ngày lễ</option></select></label>
  <fieldset><legend>Ngày bắt đầu khung giờ</legend></fieldset>
  <label><input name="all" type="checkbox" checked> Cả ngày</label>
  <div hidden><input aria-label="Bắt đầu" name="start" type="time" value="06:00"> – <input aria-label="Kết thúc" name="end" type="time" value="22:00"></div>
  <small>Giờ Việt Nam. Chọn giờ kết thúc sớm hơn để đặt lịch qua đêm.</small>
  <p role="alert"></p><button type="button">Hủy</button> <button type="submit">Lưu biển</button></form>`;
  const form=dialog.querySelector('form'),f=form.elements;
  form.querySelector('h3').textContent=item.label;
  if(base[2]){
    const l=document.createElement('label');
    l.textContent='Giới hạn trên biển · '+measures[base[2]];
    const n=document.createElement('input');
    Object.assign(n,{type:'number',name:'limit',min:'0.001',max:'999',step:'any'});
    l.append(n);form.querySelector('h3').after(l);
    f.heading.onchange=()=>n.required=!!f.heading.value;
  }
  headings.forEach((h,i)=>f.heading.add(new Option('Đi về hướng '+h,i)));
  for(const mask of [3,1,2])if((mask&base[0])===mask)f.vehicle.add(new Option(['','Ô tô','Xe máy','Ô tô và xe máy'][mask],mask));
  for(const i of [1,2,3,4,5,6,0]){
    const label=document.createElement('label');
    label.innerHTML='<input checked name="days" type="checkbox" value="'+days[i]+'">'+vietnamese(days[i]);
    form.querySelector('fieldset').append(label);
  }
  f.holiday.onchange=()=>form.querySelector('fieldset').hidden=f.holiday.value==='only';
  f.all.onchange=()=>form.querySelector('div').hidden=f.all.checked;
  form.querySelector('button').onclick=()=>dialog.close();
  form.onsubmit=e=>{
    e.preventDefault();
    if(!f.heading.value){dialog.close();save(item);return}
    const selected=new FormData(form).getAll('days');
    if((!selected.length&&f.holiday.value!=='only')||(!f.all.checked&&(!f.start.value||!f.end.value||f.start.value===f.end.value))){
      form.querySelector('[role=alert]').textContent='Kiểm tra lại ngày và giờ áp dụng.';return;
    }
    const spec=(f.holiday.value==='only'?'PH ':selected.length===7?'':selected.join(',')+' ')+(f.all.checked?'00:00-24:00':f.start.value+'-'+f.end.value)+(f.holiday.value==='off'?'; PH off':'');
    const rule={code:item.code,mask:+f.vehicle.value,heading:+f.heading.value,spec};
    if(base[2])rule.limit=Number(f.limit.value);
    dialog.close();save({...item,rule});
  };
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);dialog.showModal();
}
