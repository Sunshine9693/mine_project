import { env, pipeline, RawImage } from '@huggingface/transformers';
env.allowLocalModels=false;
env.backends.onnx.wasm.numThreads=globalThis.crossOriginIsolated ? Math.min(4,globalThis.navigator?.hardwareConcurrency||1) : 1;
const engines=new Map();
let queue=Promise.resolve();
const run=async ({id,mode,image})=>{
  try {
    const background=mode==='background';
    if (!background && mode!=='detect') throw new Error('Choose a supported image tool.');
    if (!engines.has(mode)) engines.set(mode,pipeline(background?'background-removal':'object-detection',background?'onnx-community/ormbg-ONNX':'Xenova/detr-resnet-50',{
      revision:background?'034e2d884afbab897e10e78fc5bb566b29533fd6':'8be7ab59ff663484ee9ba2e8d8f267330d5ad03e',
      dtype:'q8',device:'wasm',progress_callback:(progress)=>{ if(progress.status==='progress')self.postMessage({id,progress:Math.round(progress.progress||0)}); },
    }).catch(error=>{engines.delete(mode);throw error;}));
    const engine=await engines.get(mode);
    self.postMessage({id,progress:100,stage:'processing'});
    const input=await RawImage.fromBlob(image);
    if (background) {
      const output=await engine([input]);
      self.postMessage({id,result:{blob:await output[0].toBlob()}});
    } else {
      const objects=await engine(input,{threshold:0.65,percentage:true});
      self.postMessage({id,result:{objects:objects.slice(0,30)}});
    }
  } catch(error) { self.postMessage({id,error:error.message||'Image processing failed.'}); }
};
self.onmessage=({data})=>{queue=queue.then(()=>run(data));};
