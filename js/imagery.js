// Some unavailable Esri tiles are valid grey images returned with status 200.
export function placeholder(pixels){
  let gray=0;
  for(let i=0;i<pixels.length;i+=4){
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
    if(pixels[i+3]>245&&r>=195&&r<=215&&Math.max(r,g,b)-Math.min(r,g,b)<=2)gray++;
  }
  return gray>pixels.length/4*.88;
}
function canvas(size){
  const c=document.createElement('canvas');
  c.width=c.height=size;
  return c;
}
async function png(c){
  const blob=await new Promise(resolve=>c.toBlob(resolve));
  return blob.arrayBuffer();
}
export function installImagery(lib){
  lib.addProtocol('ynsat',async ({url},{signal})=>{
    const [,kind,zs,ys,xs]=url.match(/^ynsat:\/\/(image|labels)\/(\d+)\/(\d+)\/(\d+)/);
    const z=+zs,x=+xs,y=+ys,labels=kind==='labels';
    const service=labels?'Reference/World_Transportation':'World_Imagery';
    const thumb=canvas(20).getContext('2d',{willReadFrequently:true});
    for(let level=z;level>=Math.max(0,z-(labels?0:3));level--){
      const scale=2**(z-level);
      const path=level+'/'+Math.floor(y/scale)+'/'+Math.floor(x/scale);
      let image;
      try{
        const response=await fetch('https://server.arcgisonline.com/ArcGIS/rest/services/'+service+'/MapServer/tile/'+path+'?blankTile=false',{signal});
        if(!response.ok||response.headers.get('blank-tile')==='true')continue;
        const blob=await response.blob();
        image=await createImageBitmap(blob);
        thumb.clearRect(0,0,20,20);
        thumb.drawImage(image,0,0,20,20);
        if(placeholder(thumb.getImageData(0,0,20,20).data))continue;
        if(scale===1)return {data:await blob.arrayBuffer()};
        const c=canvas(256),size=image.width/scale;
        c.getContext('2d').drawImage(image,(x%scale)*size,(y%scale)*size,size,size,0,0,256,256);
        return {data:await png(c)};
      }catch(err){
        if(signal.aborted)throw err;
        break;
      }finally{image?.close()}
    }
    if(labels)return {data:await png(canvas(256))};
    const street=await fetch('https://tile.openstreetmap.org/'+z+'/'+x+'/'+y+'.png',{signal});
    if(!street.ok)throw Error('Không tải được nền bản đồ');
    return {data:await street.arrayBuffer()};
  });
}
