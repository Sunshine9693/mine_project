const MEAN=[0.485,0.456,0.406],STD=[0.229,0.224,0.225];
export const normalizeCutoutPixels=(pixels,channels=3)=>{
  if(![3,4].includes(channels)||pixels.length%channels)throw new Error('Invalid cutout image pixels.');
  const count=pixels.length/channels,values=new Float32Array(count*3);
  for(let i=0;i<count;i++)for(let c=0;c<3;c++)values[c*count+i]=(pixels[i*channels+c]/255-MEAN[c])/STD[c];
  return values;
};
export const alphaFromLogits=(logits)=>Uint8Array.from(logits,value=>Number.isFinite(value)?Math.round(255/(1+Math.exp(-value))):0);

const boxMean=(source,width,height,radius,result,scratch)=>{
  for(let y=0;y<height;y++){
    let sum=0;
    for(let x=0;x<=Math.min(radius,width-1);x++)sum+=source[y*width+x];
    for(let x=0;x<width;x++){
      scratch[y*width+x]=sum/(Math.min(width-1,x+radius)-Math.max(0,x-radius)+1);
      if(x-radius>=0)sum-=source[y*width+x-radius];
      if(x+radius+1<width)sum+=source[y*width+x+radius+1];
    }
  }
  for(let x=0;x<width;x++){
    let sum=0;
    for(let y=0;y<=Math.min(radius,height-1);y++)sum+=scratch[y*width+x];
    for(let y=0;y<height;y++){
      result[y*width+x]=sum/(Math.min(height-1,y+radius)-Math.max(0,y-radius)+1);
      if(y-radius>=0)sum-=scratch[(y-radius)*width+x];
      if(y+radius+1<height)sum+=scratch[(y+radius+1)*width+x];
    }
  }
};

// A bounded, linear-time guided matte follows real image edges instead of
// sharpening/eroding the outline. Keep this at <=1536px to cap workspace memory.
export const refineCutoutMatte=(rgb,mask,width,height,radius=4)=>{
  const count=width*height;
  if(rgb.length!==count*3||mask.length!==count)throw new Error('Invalid guided matte dimensions.');
  const guide=new Float32Array(count),p=new Float32Array(count),meanI=new Float32Array(count),meanP=new Float32Array(count),a=new Float32Array(count),b=new Float32Array(count),meanA=new Float32Array(count),meanB=new Float32Array(count),scratch=new Float32Array(count);
  for(let i=0;i<count;i++){guide[i]=(0.299*rgb[i*3]+0.587*rgb[i*3+1]+0.114*rgb[i*3+2])/255;p[i]=mask[i]/255;}
  boxMean(guide,width,height,radius,meanI,scratch);boxMean(p,width,height,radius,meanP,scratch);
  for(let i=0;i<count;i++)a[i]=guide[i]*guide[i];
  boxMean(a,width,height,radius,meanA,scratch);
  for(let i=0;i<count;i++)b[i]=guide[i]*p[i];
  boxMean(b,width,height,radius,meanB,scratch);
  for(let i=0;i<count;i++){a[i]=(meanB[i]-meanI[i]*meanP[i])/(Math.max(0,meanA[i]-meanI[i]*meanI[i])+0.001);b[i]=meanP[i]-a[i]*meanI[i];}
  boxMean(a,width,height,radius,meanA,scratch);boxMean(b,width,height,radius,meanB,scratch);
  return Uint8Array.from(guide,(value,i)=>mask[i]<=4?0:mask[i]===255?255:Math.round(255*Math.max(0,Math.min(1,meanA[i]*value+meanB[i]))));
};
export const applyCutoutAlpha=(pixels,mask)=>{
  if(pixels.length!==mask.length*4)throw new Error('Cutout mask size does not match the image.');
  for(let i=0;i<mask.length;i++)pixels[i*4+3]=Math.round(pixels[i*4+3]*mask[i]/255);
  return pixels;
};

// Unmix nearby background color only along soft, originally opaque edges.
// Alpha stays unchanged, so hair detail is not eroded or turned into a hard cut.
export const decontaminateCutoutEdges=(pixels,mask,width,height)=>{
  if(mask.length!==width*height||pixels.length!==mask.length*4)throw new Error('Invalid edge mask dimensions.');
  const directions=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x,a=mask[i]/255;
    if(mask[i]<16||mask[i]>248||pixels[i*4+3]!==255)continue;
    let red=0,green=0,blue=0,count=0;
    for(const radius of [1,2,4,8]){
      for(const [dx,dy]of directions){
        const nx=x+dx*radius,ny=y+dy*radius;
        if(nx<0||ny<0||nx>=width||ny>=height)continue;
        const n=ny*width+nx;
        if(mask[n]>8||pixels[n*4+3]!==255)continue;
        red+=pixels[n*4];green+=pixels[n*4+1];blue+=pixels[n*4+2];count++;
      }
      if(count)break;
    }
    if(!count)continue;
    const background=[red/count,green/count,blue/count];
    for(let c=0;c<3;c++)pixels[i*4+c]=Math.max(0,Math.min(255,Math.round((pixels[i*4+c]-(1-a)*background[c])/a)));
  }
  return pixels;
};
