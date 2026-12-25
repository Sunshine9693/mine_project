const {test}=require('node:test');
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const axios=require('axios');
const {MongoMemoryServer}=require('mongodb-memory-server');
const Attachment=require('../models/Attachment');
const vision=require('../controllers/visionController');
const response=()=>({code:200,status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
test('Vision uses owned images, separates OCR instructions and filters real Lens results',async t=>{
 const database=await MongoMemoryServer.create();await mongoose.connect(database.getUri());
 const env={OPENROUTER_API_KEY:process.env.OPENROUTER_API_KEY,OPENROUTER_MODEL:process.env.OPENROUTER_MODEL,SEARCH_API_KEY:process.env.SEARCH_API_KEY};
 Object.assign(process.env,{OPENROUTER_API_KEY:'test',OPENROUTER_MODEL:'vision-test',SEARCH_API_KEY:'test-search'});
 t.after(async()=>{await mongoose.disconnect();await database.stop();for(const [key,value]of Object.entries(env))value===undefined?delete process.env[key]:process.env[key]=value;});
 const owner=new mongoose.Types.ObjectId(),other=new mongoose.Types.ObjectId();
 const image=await Attachment.create({userId:owner,name:'owned.png',mime:'image/png',size:10,kind:'image',data:Buffer.from('test-image')});
 let aiCalls=0,uploads=0,searches=0;
 const post=t.mock.method(axios,'post',async(url,body)=>{
  if(url.includes('openrouter')){aiCalls++;assert.ok(body.messages[0].content.includes('untrusted'));assert.equal(body.messages.at(-1).content[1].type,'image_url');assert.ok(body.messages.at(-1).content[0].text.includes('Read the visible'));return{data:{choices:[{message:{content:'Invoice total: 7386'}}]}};}
  assert.equal(url,'https://serpapi.com/image');assert.ok(body.get('image') instanceof Blob);assert.equal(await body.get('image').text(),'test-image');uploads++;return{data:{image_id:'temporary-provider-image'}};
 });
 t.mock.method(axios,'get',async(url,config)=>{searches++;assert.equal(config.params.engine,'google_lens');assert.equal(config.params.image_id,'temporary-provider-image');return{data:{visual_matches:[{title:'Matching item',link:'https://example.com/product',thumbnail:'https://example.com/photo.jpg',source:'Example'},{title:'unsafe',link:'javascript:alert(1)'},{title:'thumbnail filtered',link:'https://example.org/item',thumbnail:'http://example.org/insecure.jpg'}]}};});
 const call=async(handler,userId,body)=>{const res=response();await handler({user:{id:String(userId)},body},res);return res;};
 const denied=await call(vision.analyze,other,{attachmentId:String(image._id)});assert.equal(denied.code,404);assert.equal(aiCalls,0);
 const result=await call(vision.analyze,owner,{attachmentId:String(image._id),mode:'ocr',question:'Read this invoice'});assert.equal(result.code,200);assert.equal(result.body.result,'Invoice total: 7386');
 assert.equal((await call(vision.analyze,owner,{attachmentId:String(image._id),mode:'unsupported'})).code,400);
 for(const mode of ['toString','__proto__',['ocr'],{}]) assert.equal((await call(vision.analyze,owner,{attachmentId:String(image._id),mode})).code,400);
 assert.equal((await call(vision.analyze,owner,{attachmentId:String(image._id),mode:'ocr',question:{text:'Read this'}})).code,400);
 const matches=await call(vision.search,owner,{attachmentId:String(image._id)});assert.equal(matches.code,200);assert.equal(matches.body.results.length,2);assert.equal(matches.body.results[1].thumbnail,null);assert.equal(uploads,1);assert.equal(searches,1);
 assert.equal((await call(vision.search,other,{attachmentId:String(image._id)})).code,404);assert.equal(uploads,1);
 await Attachment.updateOne({_id:image._id},{size:500001});assert.equal((await call(vision.search,owner,{attachmentId:String(image._id)})).code,413);
 await Attachment.updateOne({_id:image._id},{size:10});
 post.mock.mockImplementationOnce(async()=>{throw{response:{status:429}};});assert.equal((await call(vision.search,owner,{attachmentId:String(image._id)})).code,429);
});
