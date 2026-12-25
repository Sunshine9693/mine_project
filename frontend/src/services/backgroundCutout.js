import { AutoModel, RawImage, Tensor } from '@huggingface/transformers';
import { normalizeCutoutPixels,alphaFromLogits,applyCutoutAlpha,decontaminateCutoutEdges,refineCutoutMatte } from './cutoutMatte.js';

const MODEL='shozebDev/birefnet-lite-512-onnx';
const REVISION='a1ef059c89d8982b4b5f801915024d8e2d55ea87';
const SIDE=512;

// This export has no processor file: use its documented RGB/ImageNet input and
// explicit logits -> sigmoid matte. A fixed 512 input avoids the 1024 memory peak.
export const createBackgroundEngine=async(progress)=>{
  let model,device='wasm',dtype='fp32';
  try{
    const adapter=await globalThis.navigator?.gpu?.requestAdapter({powerPreference:'high-performance'});
    const info=adapter?.info;
    const software=/swiftshader|llvmpipe|software/i.test(`${info?.vendor||''} ${info?.architecture||''} ${info?.description||''}`);
    if(adapter&&!info?.isFallbackAdapter&&!software){
      device='webgpu';
      dtype=adapter.features.has('shader-f16')?'fp16':'fp32';
    }
  }catch{ /* CPU is available when WebGPU is blocked or unsupported. */ }
  const choices=device==='webgpu'?[{device,dtype},{device:'wasm',dtype:'fp32'}]:[{device,dtype}];
  let attempt=0;
  const load=async()=>{
    let failure;
    for(;attempt<choices.length;attempt++){
      const option=choices[attempt];
      try{return await AutoModel.from_pretrained(MODEL,{revision:REVISION,device:option.device,dtype:option.dtype,progress_callback:progress});}
      catch(error){failure=error;}
    }
    throw failure||new Error('The cutout engine could not start.');
  };
  model=await load();
  return {
    async run(input){
      const resized=await input.clone().rgb().resize(SIDE,SIDE);
      const inputs={input_image:new Tensor('float32',normalizeCutoutPixels(resized.data),[1,3,SIDE,SIDE])};
      let output;
      while(!output){
        try{
          const candidate=await model(inputs);
          const data=candidate.output_image?.data;
          if(!data||data.length!==SIDE*SIDE||data.some(value=>!Number.isFinite(value)))throw new Error('The background model returned an invalid mask.');
          output=candidate;
        }catch(error){
          await model.dispose().catch(()=>{});attempt++;
          if(attempt>=choices.length)throw error;
          model=await load();
        }
      }
      const logits=output.output_image;
      if(!logits||logits.data.length!==SIDE*SIDE)throw new Error('The background model returned an invalid mask.');
      const scale=Math.min(1,1536/Math.max(input.width,input.height));
      const guide=await input.clone().rgb().resize(Math.max(1,Math.round(input.width*scale)),Math.max(1,Math.round(input.height*scale)));
      const coarse=await new RawImage(alphaFromLogits(logits.data),SIDE,SIDE,1).resize(guide.width,guide.height);
      const mask=await new RawImage(refineCutoutMatte(guide.data,coarse.data,guide.width,guide.height),guide.width,guide.height,1).resize(input.width,input.height);
      const cutout=input.clone().rgba();decontaminateCutoutEdges(cutout.data,mask.data,input.width,input.height);applyCutoutAlpha(cutout.data,mask.data);
      return {blob:await cutout.toBlob(),device:choices[attempt].device};
    },
    dispose:()=>model.dispose(),
  };
};
