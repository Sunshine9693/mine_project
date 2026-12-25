import React,{useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import api from '../services/api';
import {prepareVisionImage,dataUrl,highlightObjects} from '../services/visionImages.js';

export default function VisionPage(){
  const [file,setFile]=useState(null),[preview,setPreview]=useState(''),[attachment,setAttachment]=useState(null),[cloud,setCloud]=useState(null);
  const [mode,setMode]=useState('describe'),[question,setQuestion]=useState(''),[answer,setAnswer]=useState(''),[matches,setMatches]=useState(null),[objects,setObjects]=useState([]);
  const [output,setOutput]=useState(''),[outputKind,setOutputKind]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState(''),[progress,setProgress]=useState('');
  const [completed,setCompleted]=useState(0),[resultFocus,setResultFocus]=useState('analysis');
  const worker=useRef(null),pending=useRef(null),epoch=useRef(0),urls=useRef([]),outputUrl=useRef(''),resultsRef=useRef(null);
  const cutoutCache=useRef(null);
  const urlFor=(blob)=>{const url=URL.createObjectURL(blob);urls.current.push(url);return url;};
  const replaceOutput=(blob)=>{
    if(outputUrl.current){URL.revokeObjectURL(outputUrl.current);urls.current=urls.current.filter(url=>url!==outputUrl.current);}
    outputUrl.current=blob?urlFor(blob):'';setOutput(outputUrl.current);
  };
  useEffect(()=>{
    if(completed)resultsRef.current?.querySelector(`[data-vision-result="${resultFocus}"]`)?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  },[completed,resultFocus]);
  useEffect(()=>()=>{epoch.current++;cutoutCache.current=null;worker.current?.terminate();pending.current?.reject(new Error('Image processing stopped.'));for(const url of urls.current)URL.revokeObjectURL(url);},[]);
  const choose=async(event)=>{
    const chosen=event.target.files?.[0];event.target.value='';if(!chosen)return;
    const current=++epoch.current;setBusy('Preparing image…');setError('');setProgress('');
    try{
      const prepared=await prepareVisionImage(chosen);if(current!==epoch.current)return;
      for(const url of urls.current)URL.revokeObjectURL(url);urls.current=[];outputUrl.current='';cutoutCache.current=null;
      setFile(chosen);setPreview(urlFor(chosen));setCloud(prepared.cloud);setAttachment(null);setAnswer('');setMatches(null);setObjects([]);setOutput('');setOutputKind('');
    }catch(e){if(current===epoch.current)setError(e.message);}finally{if(current===epoch.current)setBusy('');}
  };
  const uploaded=async()=>{
    if(attachment)return attachment;
    const {data}=await api.post('/ai/attachments',{name:'vision-'+file.name.replace(/\.[^.]+$/,'')+'.jpg',dataUrl:await dataUrl(cloud)},{timeout:60000});
    setAttachment(data.attachment);return data.attachment;
  };
  const server=async(search=false)=>{
    const current=epoch.current;setBusy(search?'Searching visually…':'Analyzing image…');setError('');setProgress('');
    try{
      const image=await uploaded();const {data}=await api.post(search?'/ai/vision/search':'/ai/vision/analyze',{attachmentId:image.id,mode,question},{timeout:65000});
      if(current!==epoch.current)return;
      if(search)setMatches(data.results);else setAnswer(data.result);
      setResultFocus(search?'matches':'analysis');setCompleted(value=>value+1);
    }catch(e){if(current===epoch.current)setError(e.response?.data?.message||e.message||'Image request failed.');}finally{if(current===epoch.current)setBusy('');}
  };
  const cancelLocal=()=>{
    epoch.current++;worker.current?.terminate();worker.current=null;
    pending.current?.reject(new Error('Local processing canceled.'));pending.current=null;
    setBusy('');setError('');setProgress('Local processing canceled. Your previous result is still available.');
  };
  const local=async(mode)=>{
    if(mode==='background'&&cutoutCache.current?.file===file){
      setObjects([]);replaceOutput(cutoutCache.current.blob);setOutputKind('background');setResultFocus('output');setCompleted(value=>value+1);setError('');setProgress('Done. Reused the cutout for this image.');return;
    }
    const current=epoch.current;setBusy(mode==='background'?'Removing background…':'Finding objects…');setProgress(mode==='background'?'Preparing the cutout model. First setup downloads model files; later images reuse it.':'Loading the local model. First use may take a minute.');setError('');
    try{
      if(!worker.current){
        const engine=new Worker(new URL('../services/visionWorker.js',import.meta.url),{type:'module'});worker.current=engine;
        engine.onmessage=({data})=>{if(data.progress!==undefined){setProgress(data.stage==='processing'?'Processing the image…':`Downloading model files: ${data.progress}%`);return;}if(data.error)pending.current?.reject(new Error(data.error));else pending.current?.resolve(data.result);};
        engine.onerror=()=>{pending.current?.reject(new Error('Local model could not load. Check the connection and try again.'));worker.current?.terminate();worker.current=null;};
      }
      const result=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{worker.current?.terminate();worker.current=null;reject(new Error('Image processing timed out. Try a smaller image.'));},mode==='background'?300000:180000);pending.current={resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}};worker.current.postMessage({id:current,mode,image:file});});
      if(current!==epoch.current)return;
      let processed=result.blob;
      if(mode==='detect'){
        setObjects(result.objects);
        if(!result.objects.length){replaceOutput(null);setOutputKind('');setProgress('No supported objects detected above 65% confidence.');return;}
        processed=await highlightObjects(file,result.objects);
      }
      if(current!==epoch.current)return;
      if(mode==='background'){setObjects([]);cutoutCache.current={file,blob:processed};}
      replaceOutput(processed);setOutputKind(mode);
      setResultFocus('output');setCompleted(value=>value+1);
      setProgress('Done. The image was processed on this device.');
    }catch(e){if(current===epoch.current){setProgress('');setError(e.message);}}finally{pending.current=null;if(current===epoch.current)setBusy('');}
  };
  return <div className="mx-auto w-full max-w-5xl space-y-5 pb-8">
    <header className="flex flex-wrap gap-3 justify-between items-center"><div><h1 className="text-2xl font-semibold">AURA Vision</h1><p className="text-sm mt-1 text-aura-text-secondary">Understand images, read text, find visual matches and create cutouts.</p></div><Link to="/assistant" className="underline text-sm">Back to assistant</Link></header>
    <label className="glass-card rounded-2xl p-4 block"><span className="font-medium">Upload an image</span><input className="block mt-3 max-w-full text-sm" aria-label="Vision image" type="file" accept="image/png,image/jpeg,image/webp" onChange={choose} disabled={!!busy}/><span className="block text-xs mt-2">PNG, JPG or WebP · up to 3 MB. Cloud analysis uses a resized copy.</span></label>
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700 text-sm">{error}</p>}
    {(busy||progress)&&<p role="status" className="text-sm">{busy} {progress}</p>}
    {(busy==='Removing background…'||busy==='Finding objects…')&&<button type="button" className="text-sm underline" onClick={cancelLocal}>Cancel local processing</button>}
    {file&&<div className="grid gap-5 lg:grid-cols-2">
      <section className="space-y-4 min-w-0"><div className="glass-card rounded-2xl p-3"><img src={preview} alt="Uploaded image preview" className="max-h-96 mx-auto object-contain rounded-xl max-w-full"/><p className="text-xs mt-2 break-all">{file.name}</p></div>
        <div className="glass-card p-4 rounded-2xl space-y-3"><h2 className="font-semibold">Image intelligence</h2><select aria-label="Vision analysis mode" value={mode} onChange={e=>setMode(e.target.value)} className="glass-input p-3 rounded-xl w-full" disabled={!!busy}><option value="describe">Describe scene & objects</option><option value="ocr">Read document text (OCR)</option><option value="screenshot">Explain screenshot / coding error</option><option value="classify">Classify image</option></select><textarea aria-label="Image question" value={question} onChange={e=>setQuestion(e.target.value)} maxLength={2000} placeholder="Optional: ask about something in this image" className="glass-input p-3 rounded-xl w-full" disabled={!!busy}/><button className="btn-gradient-purple rounded-xl px-4 py-3 disabled:opacity-50" disabled={!!busy} onClick={()=>server()}>Analyze image</button><p className="text-xs text-aura-text-secondary">Analysis sends the resized image to your configured AI provider. Unclear text and objects may be misread.</p></div>
        <div className="glass-card p-4 rounded-2xl space-y-3"><h2 className="font-semibold">Search by image</h2><p className="text-sm">Find similar products, objects and images with Google Lens.</p><button className="btn-gradient-purple rounded-xl px-4 py-3 disabled:opacity-50" disabled={!!busy} onClick={()=>server(true)}>Find visual matches</button><p className="text-xs text-aura-text-secondary">This sends the resized image to SerpAPI / Google Lens. Similarity does not confirm an exact product or identity.</p></div>
        <div className="glass-card p-4 rounded-2xl space-y-3"><h2 className="font-semibold">Local image tools</h2><div className="flex flex-wrap gap-2"><button className="glass-input rounded-xl p-3 disabled:opacity-50" disabled={!!busy} onClick={()=>local('background')}>Remove background</button><button className="glass-input rounded-xl p-3 disabled:opacity-50" disabled={!!busy} onClick={()=>local('detect')}>Highlight objects</button></div><p className="text-xs text-aura-text-secondary">Models download on first use. These tools run on your device. Highlighting supports common objects; cutout edges and complex backgrounds can need refinement.</p></div>
      </section>
      <section ref={resultsRef} className="space-y-4 min-w-0" aria-label="Vision results">
        {answer&&<article data-vision-result="analysis" className="glass-card rounded-2xl p-4"><h2 className="font-semibold mb-3">Analysis</h2><p className="whitespace-pre-wrap text-sm break-words leading-relaxed">{answer}</p></article>}
        {output&&<div data-vision-result="output" className="glass-card p-4 rounded-2xl space-y-3"><h2 className="font-semibold">{outputKind==='background'?'Background removed':'Objects highlighted'}</h2><div style={{background:'repeating-conic-gradient(#eee 0% 25%,white 0% 50%) 0 / 20px 20px'}}><img src={output} alt="Processed image result" className="max-w-full max-h-96 object-contain mx-auto"/></div><a href={output} download="aura-vision-result.png" className="underline text-sm">Download PNG</a></div>}
        {!!objects.length&&<div className="glass-card rounded-2xl p-4"><h2 className="font-semibold mb-2">Detected objects</h2><ul className="text-sm space-y-1">{objects.map((object,i)=><li key={i}>{object.label} · {Math.round(object.score*100)}%</li>)}</ul></div>}
        {matches!==null&&<div data-vision-result="matches" className="space-y-3"><h2 className="font-semibold">Visual matches · Google Lens</h2>{!matches.length&&<p>No visual matches found. Try a clearer image or a closer crop.</p>}<div className="grid grid-cols-2 gap-3">{matches.map((item,i)=><a key={item.url+'-'+i} href={item.url} target="_blank" rel="noopener noreferrer" className="glass-card rounded-2xl p-3 min-w-0">{item.thumbnail&&<img src={item.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-32 w-full object-contain rounded-lg"/>}<p className="text-sm mt-2 break-words line-clamp-3">{item.title}</p><p className="text-xs mt-2 break-words">{item.source} {item.price||''}</p></a>)}</div></div>}
        {!answer&&!output&&matches===null&&<div className="glass-card rounded-2xl p-6 text-sm text-aura-text-secondary">Choose an analysis or image tool to see the result here.</div>}
      </section>
    </div>}
  </div>;
}
