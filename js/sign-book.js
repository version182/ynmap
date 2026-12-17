import {book,catalog} from './road-types.js?v=950';

const fold=s=>s.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]/g,'');
const index=book.map(h=>({h,text:fold(h.code+h.name)}));
const sheets=new Map();
for(const h of book){
  if(!sheets.has(h.file))sheets.set(h.file,[]);
  sheets.get(h.file).push(h.code);
}
export function openSignBook(pin){
  const dialog=document.createElement('dialog');
  dialog.className='sign-book';
  dialog.setAttribute('aria-labelledby','sb-title');
  dialog.innerHTML=`<header><div><small>QCVN 41:2024/BGTVT</small>
    <h2 id="sb-title">Biển báo Việt Nam</h2></div><button type="button" aria-label="Đóng">×</button></header>
    <div class="sb-search"><input type="search" aria-label="Tìm biển" placeholder="Mã hoặc tên biển, ví dụ cam re" autofocus>
    <select aria-label="Nhóm biển"><option value="">Tất cả nhóm</option></select></div>
    <p role="status"></p><section></section>
    <footer>Hình minh họa có thể gồm nhiều mẫu. Trị số trên hình chỉ là ví dụ. <a href="https://cdn.thuvienphapluat.vn/uploads/DOC2HTM/TC_921296.htm" target="_blank" rel="noopener noreferrer">Xem quy chuẩn</a></footer>`;
  const get=s=>dialog.querySelector(s);
  const input=get('input'),select=get('select'),list=get('section');
  for(const g of new Set(book.map(h=>h.group)))select.add(new Option(g,g));
  get('header button').onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  function render(){
    const q=fold(input.value);
    const matches=index.filter(({h,text})=>(!select.value||select.value===h.group)&&text.includes(q));
    get('p').textContent=matches.length+' / '+book.length+' mã và biến thể · '+(pin?'Chọn biển để ghim tại điểm đã giữ':'Nhấn vào hình để xem lớn');
    list.replaceChildren();
    list.scrollTop=0;
    if(!matches.length)list.textContent='Không tìm thấy biển. Thử đổi nhóm hoặc nhập mã khác.';
    for(const {h} of matches){
      const card=document.createElement('article');
      const codes=sheets.get(h.file);
      card.innerHTML='<button type="button" class="sb-image"><img loading="lazy" alt=""></button><strong></strong><div></div><small></small>';
      const img=card.querySelector('img');
      img.src='./icons/signs/'+h.file;
      img.alt='Phóng to hình '+codes.join(', ');
      card.querySelector('button').onclick=()=>{
        const big=document.createElement('dialog');
        big.className='sb-big';
        big.innerHTML='<button type="button">Đóng ×</button><p></p>';
        big.querySelector('p').textContent=codes.join(' · ');
        big.append(img.cloneNode());
        dialog.append(big);
        big.querySelector('button').onclick=()=>big.close();
        big.onclose=()=>big.remove();
        big.showModal();
      };
      card.querySelector('strong').textContent=h.code;
      card.querySelector('div').textContent=h.name;
      card.querySelector('small').textContent=codes.length>1?'Hình chung · '+codes.join(', '):h.group;
      if(pin){
        const btn=document.createElement('button');
        btn.type='button';
        btn.textContent='Ghim '+h.code;
        let speed;
        if(h.code==='P.127'){
          speed=document.createElement('select');
          speed.setAttribute('aria-label','Tốc độ ghi trên biển');
          speed.add(new Option('Chưa rõ tốc độ',''));
          for(const h of catalog.filter(i=>i.type==='maxspeed'))speed.add(new Option(h.speedLimit+' km/h',h.speedLimit));
          card.append(speed);
        }
        btn.onclick=()=>{
          const chosen=speed?.value?catalog.find(i=>i.type==='maxspeed'&&i.speedLimit===Number(speed.value)):h;
          dialog.close();
          pin(chosen);
        };
        card.append(btn);
      }
      list.append(card);
    }
  }
  input.oninput=select.onchange=render;
  document.body.append(dialog);
  render();
  dialog.showModal();
}
