// Metadata for user pins and explicitly tagged OSM features.
const groups=[
 ['Camera','traffic_camera','📷',250,['Camera giao thông','Camera giám sát xử phạt','Camera vượt đèn đỏ','Camera nhận diện biển số','Camera giám sát làn đường','Camera tốc độ trung bình']],
 ['Camera','speed_camera','📷',320,['Camera tốc độ']],
 ['Đèn tín hiệu','traffic_signals','🚦',160,['Đèn giao thông','Đèn cho người đi bộ','Đèn cảnh báo đường sắt']],
 ['Biển cấm','ban','⊘',160,['Cấm đi ngược chiều','Cấm rẽ trái','Cấm rẽ phải','Cấm quay đầu','Cấm ô tô','Cấm xe máy','Cấm xe tải','Cấm vượt','Cấm dừng và đỗ xe','Cấm đỗ xe','Giới hạn tải trọng','Giới hạn chiều cao','Hạn chế theo khung giờ']],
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
 'P.130':'Cấm dừng và đỗ xe','P.131a':'Cấm đỗ xe','W.208':'Nhường đường','W.210':'Giao cắt đường sắt',
 'W.221b':'Gờ giảm tốc','W.227':'Công trường','W.245a':'Đi chậm','W.224':'Người đi bộ',
 'R.420':'Bắt đầu khu dân cư','R.421':'Hết khu dân cư','I.423b':'Lối sang đường',
 'Go straight/ Turn right':'Đi thẳng hoặc rẽ phải','Go straight/ Turn left':'Đi thẳng hoặc rẽ trái',
 'maxheight':'Giới hạn chiều cao','Đi chậm':'Đi chậm'
}));
export function signInfo(raw){
  const code=raw.replace(/^(VN|VI):/,'').split(': ')[0];
  return byName.get(codes.get(code));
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
