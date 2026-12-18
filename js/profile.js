export const measures={maxweight:'Khối lượng toàn bộ khi có tải (tấn)',maxaxleload:'Tải trục lớn nhất (tấn)',maxheight:'Cao (m)',maxwidth:'Rộng (m)',maxlength:'Dài (m)'};
const defaults='2026-01-01 2026-02-17 2026-04-26 2026-04-30 2026-05-01 2026-09-02 2026-11-24 2027-01-01 2027-02-06 2027-04-16 2027-04-30 2027-05-01 2027-09-02 2027-11-24';
function read(k,fallback){
 try{return JSON.parse(localStorage.getItem('yn93-'+k))??fallback}catch{return fallback}
}
let calendar=new Set(read('dates',defaults.split(' ')));
export const holiday=d=>calendar.has(d.toISOString().slice(0,10));
export const profile=v=>read(v,{});
export function dimensionMarkers(data){
 const codes={maxweight:"P.115",maxaxleload:"P.116",maxheight:"P.117",maxwidth:"P.118",maxlength:"P.119"};
 return data.map(([id,[lon,lat],spec,k,n])=>{
   const label="OSM · "+measures[k]+" ≤ "+n+(spec?" · "+spec:"");
   return {id:"size-"+id+k,type:"info",lat,lon,approximate:true,dimensionCode:codes[k],dimensionValue:Number(n),alertMeters:spec?0:200,icon:"↕",label,speech:"Kiểm tra biển phía trước. "+label};
 });
}
export function openProfile(vehicle,done){
 const dialog=document.createElement('dialog');
 dialog.className='pin-rule';
 dialog.innerHTML=`<form><h3>Thông số ${vehicle==='car'?'ô tô':'xe máy'}</h3>
 <p>Nhập cả xe và hàng. Để trống thông số chưa biết, ứng dụng sẽ bỏ qua giới hạn tương ứng.</p>
 <label>Nhắc khi đường thiếu dữ liệu (km/h)<input type="number" name="reminder" min="5" max="140" step="1" placeholder="Tắt"></label>
 <small>Ngưỡng cá nhân, không phải giới hạn của đường. Để trống để tắt.</small>
 <section></section><details><summary>Lịch ngày lễ cho biển phụ</summary>
 <p>Danh sách gợi ý một số ngày 2026–2027. Hãy kiểm tra và sửa theo quy định tại nơi đi, kể cả ngày nghỉ bù nếu áp dụng. Dùng chung cho cả hai loại xe.</p>
 <textarea aria-label="Ngày lễ" name="dates" rows="6" placeholder="2027-01-01"></textarea>
 <small>Mỗi ngày một dòng theo dạng năm-tháng-ngày.</small></details>
 <p role="alert"></p><button type="button">Hủy</button> <button type="submit">Lưu và tính lại</button></form>`;
 const form=dialog.querySelector('form'),f=form.elements,values=profile(vehicle);
 for(const [k,label] of Object.entries(measures)){
   const l=document.createElement('label');
   l.textContent=label;
   const input=document.createElement('input');
   Object.assign(input,{type:'number',step:'any',min:'0.001',max:'999',name:k,value:values[k]??'',inputMode:'decimal'});
   l.append(input);form.querySelector('section').append(l);
 }
 f.reminder.value=read('reminder-'+vehicle,'');
 f.dates.value=[...calendar].sort().join('\n');
 form.querySelector('button').onclick=()=>dialog.close();
 form.onsubmit=e=>{
   e.preventDefault();
   const dates=f.dates.value.trim().split(/\s+/).filter(Boolean);
   const fail=msg=>form.querySelector('[role=alert]').textContent=msg;
   for(const x of dates)if(!/^\d{4}-\d\d-\d\d$/.test(x)||!Number.isFinite(Date.parse(x))||new Date(x).toISOString().slice(0,10)!==x)return fail('Ngày không hợp lệ '+x);
   const info={};
   for(const k of Object.keys(measures))if(f[k].value)info[k]=Number(f[k].value);
   try{
     localStorage.setItem('yn93-reminder-'+vehicle,JSON.stringify(f.reminder.value?Number(f.reminder.value):''));
     localStorage.setItem('yn93-'+vehicle,JSON.stringify(info));
     localStorage.setItem('yn93-dates',JSON.stringify(dates));
   }catch{return fail('Trình duyệt chưa cho phép lưu thông tin.')}
   calendar=new Set(dates);
   dialog.close();done();
 };
 dialog.onclose=()=>dialog.remove();
 document.body.append(dialog);dialog.showModal();
}

export const reminder=vehicle=>read('reminder-'+vehicle,null);
