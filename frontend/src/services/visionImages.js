export const prepareVisionImage = async (file) => {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || !file.size || file.size>3*1024*1024) throw new Error('Choose a PNG, JPG or WebP image up to 3 MB.');
  const bitmap=await createImageBitmap(file);
  try {
    if(bitmap.width*bitmap.height>40000000)throw new Error('Choose an image under 40 megapixels.');
    const canvas=document.createElement('canvas');
    let edge=1280,blob;
    for(let attempt=0;attempt<5;attempt++){
      const scale=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.82));
      if(blob&&blob.size<=470000)break;
      edge=Math.round(edge*0.75);
    }
    if(!blob||blob.size>470000)throw new Error('Image could not be resized for visual search.');
    return {cloud:blob,width:bitmap.width,height:bitmap.height};
  }finally{bitmap.close();}
};
export const dataUrl = (blob) => new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Image could not be read.'));reader.readAsDataURL(blob);});
export const highlightObjects = async (blob,objects) => {
  const image=await createImageBitmap(blob);
  try{
    const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);ctx.lineWidth=Math.max(2,image.width/300);ctx.font=`600 ${Math.max(14,image.width/45)}px sans-serif`;
    for(const object of objects){
      const b=object.box;if(!b||![b.xmin,b.ymin,b.xmax,b.ymax].every(Number.isFinite))continue;
      const x=Math.max(0,Math.min(1,b.xmin))*image.width,y=Math.max(0,Math.min(1,b.ymin))*image.height,w=Math.max(0,Math.min(1,b.xmax)-Math.max(0,b.xmin))*image.width,h=Math.max(0,Math.min(1,b.ymax)-Math.max(0,b.ymin))*image.height;
      if(!w||!h)continue;
      ctx.strokeStyle='#7436c7';ctx.strokeRect(x,y,w,h);
      const label=`${object.label} ${Math.round(object.score*100)}%`,textWidth=ctx.measureText(label).width;
      const textY=Math.max(0,y-24);ctx.fillStyle='#7436c7';ctx.fillRect(x,textY,Math.min(image.width-x,textWidth+12),26);ctx.fillStyle='#fff';ctx.fillText(label,x+5,textY+19);
    }
    return await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  }finally{image.close();}
};
