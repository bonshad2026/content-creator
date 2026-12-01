import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import express from 'express';
process.env.DATA_DIR=path.resolve('data/test-out/reference-contracts',crypto.randomUUID());
delete process.env.GAPGPT_API_KEY;
const {contentRoutes}=await import('../src/content/content-routes.js');
const {registerContentTemplateRoutes,contentSelection,templateReferencePath,initContentTemplates}=await import('../src/content/content-catalog.js');
const {uploadRoutes}=await import('../src/media/uploads.js');
const {inspectContentMedia}=await import('../src/content/content-media.js');
const {ffmpeg}=await import('../src/media/media.js');
const {validatePersianCaption}=await import('../src/content/content-prompts.js');
const dir=process.env.DATA_DIR;fs.mkdirSync(dir,{recursive:true});
const photo=path.join(dir,'photo.png'),out=path.join(dir,'out.png'),video=path.join(dir,'fake.jpg'),voice=path.join(dir,'voice.wav');
await ffmpeg(['-f','lavfi','-i','color=c=red:s=128x160','-frames:v','1','-update','1',photo]);
await ffmpeg(['-f','lavfi','-i','color=c=blue:s=1024x1280','-frames:v','1','-update','1',out]);
await ffmpeg(['-f','lavfi','-i','color=c=red:s=64x64:d=0.2','-c:v','libx264','-f','mp4',video]);
await ffmpeg(['-f','lavfi','-i','sine=frequency=400:duration=1','-ar','8000',voice]);
const db={users:{admin:{id:'admin',usage:{}},u:{id:'u',usage:{}}},jobs:[],edits:[]};
const save=()=>fs.writeFileSync(path.join(dir,'db.json'),JSON.stringify(db));
let imageCalls=0,badCaption=true,uncertain=false,lastImageSpec,lastAnalysisBrief;
let productFixture=[{name:'کرم آزمایشی',brand:'تست',visibleText:['ULTRA PROTECTION']}];
const brief='رنگ‌ها کمی گرم‌تر باشند.\nپس‌زمینه کمی روشن‌تر باشد؛ کپشن صمیمی باشد.';
const providers={transcribe:async()=>({segments:[{text:'پس‌زمینه کمی روشن‌تر باشد؛ کپشن صمیمی باشد.'}]}),json:async spec=>{
 if(spec.system.startsWith('Inspect')){lastAnalysisBrief=spec.payload.brief;return {data:{products:productFixture,certain:!uncertain,question:'کدام محصول مدنظر است؟',choices:['کرم','لوسیون']}};}
 if(db.contents.length===1)assert.equal(spec.payload.intent,brief);
 assert.equal(spec.images.length,1);assert.equal(spec.payload.facts.orderMethod,undefined);
 return {data:{caption:badCaption?'با عبارت ULTRA PROTECTION روی بسته‌بندی':'کرم آزمایشی از برند تست.'}};
},image:async spec=>{
 if(db.contents.length===1){const data=JSON.parse(spec.prompt.split('SUPPLEMENTARY_DATA=')[1]);assert.equal(data.brief,brief);}
 lastImageSpec=spec;imageCalls++;assert.equal(spec.inputs.length,2);
 const content=db.contents.at(-1);
 if(content.pending.referenceFile){
  assert.match(spec.prompt,/IMAGE 1 is the original product photo/);
  assert.match(spec.prompt,/IMAGE 2 is the previous advertisement/);
 }else{
  assert.match(spec.prompt,/IMAGE 1 is the USER PRODUCT SOURCE/);
  assert.match(spec.prompt,/IMAGE 2 is the TEMPLATE SCENE/);
 }
 const reference=content.pending.referenceFile
   ? path.join(dir,'contents',content.id,content.pending.referenceFile)
   : templateReferencePath(content.template);
 if(content.pending.referenceFile)assert.equal(spec.inputs[1],reference);
 assert.deepEqual(fs.readFileSync(spec.inputs[1]),fs.readFileSync(reference));
 assert.notDeepEqual(fs.readFileSync(spec.inputs[0]),fs.readFileSync(spec.inputs[1]));
 fs.copyFileSync(out,spec.output,fs.constants.COPYFILE_EXCL);
}};
const app=express();app.use(express.json());
const auth=(req,res,next)=>{req.token=req.get('x-creator-token');req.user=db.users[req.token];if(!req.user)return res.sendStatus(401);next();};
const admin=(req,res,next)=>req.user.id==='admin'?next():res.status(403).json({error:'دسترسی ندارید.'});
const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){res.status(e.status||500).json({error:e.message});}};
uploadRoutes(app,{db,save,requireUser:auth,wrap,validateUpload:inspectContentMedia,maxBytes:25*1048576});
await registerContentTemplateRoutes(app,{db,save,requireUser:auth,requireAdmin:admin,wrap});
const routes=contentRoutes(app,{db,save,requireUser:auth,wrap,providers});
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const base=`http://127.0.0.1:${server.address().port}`;
const req=async(url,body,token='admin',method=body===undefined?'GET':'POST')=>{const r=await fetch(base+url,{method,headers:{'content-type':'application/json','x-creator-token':token},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
const send=async(file,token='admin')=>{const bytes=fs.readFileSync(file),s=await req('/api/uploads',{key:crypto.randomUUID().replaceAll('-',''),size:bytes.length},token);const r=await fetch(base+'/api/uploads/'+s.data.id,{method:'PUT',headers:{'x-creator-token':token,'upload-offset':'0'},body:bytes});return {id:s.data.id,status:r.status};};
let checks=0;const check=(name,fn)=>{fn();console.log('ok',name);checks++;};
try{
 check('template management is admin-only',()=>{});assert.equal((await req('/api/admin/content/templates',undefined,'u')).status,403);assert.equal((await req('/api/admin/content/templates',{},'u')).status,403);
 const a=await send(photo),b=await send(photo);
 const batch=await req('/api/admin/content/templates',{items:[{upload:a.id,requestId:'first-template',name:'قالب تست',tags:['کرم','نور گرم']},{upload:b.id,name:'قالب دوم',tags:['طلا']}]});
 check('batch uploads create two independent templates',()=>{assert.equal(batch.data.results.length,2);assert(batch.data.results.every(r=>r.ok));});
 const t=batch.data.results[0].template;
 const repeated=await req('/api/admin/content/templates',{upload:a.id,requestId:'first-template',name:'قالب تست',tags:['کرم']});
 check('retry after lost create response returns same template',()=>assert.equal(repeated.data.template.id,t.id));
 const catalog=(await req('/api/content/catalog')).data;
 check('catalog updates immediately with tags and no private assets',()=>{const x=catalog.imageTemplates.find(x=>x.id===t.id);assert.deepEqual(x.tags,['کرم','نور گرم']);assert(!x.reference&&!x.original&&!x.provider&&!x.prompt);});
 const savedSnapshot=contentSelection({imageTemplate:t.id}).image;
 await req('/api/admin/content/templates/'+t.id,{active:false,name:'نام تازه'},'admin','PUT');
 check('deactivation affects new selections, not saved reference',()=>{assert.throws(()=>contentSelection({imageTemplate:t.id}));assert(fs.existsSync(templateReferencePath(savedSnapshot)));});
 const restored=JSON.parse(fs.readFileSync(path.join(dir,'db.json')));await initContentTemplates({db:restored,save:()=>{}});
 check('template metadata and inactivity survive restart',()=>assert.throws(()=>contentSelection({imageTemplate:t.id})));
 await initContentTemplates({db,save});
 const bad=await send(video);check('video renamed JPG rejected before processing',()=>assert.equal(bad.status,415));
 const e=(await req('/api/content',{imageTemplate:'blue-splash'})).data,url='/api/content/'+e.id;
 assert.equal((await req(url,undefined,'u')).status,404);
 const v=await send(voice);await req(url+'/voice',{upload:v.id,text:'رنگ‌ها کمی گرم‌تر باشند.'});await routes.idle();
 check('voice appends to the same editable initial explanation',()=>assert.equal(db.contents[0].brief,brief));
 assert.equal((await req(url)).data.templateSample,db.contents[0].template.sample);
 const p=await send(photo);await req(url+'/photo',{upload:p.id});await req(url+'/submit',{});await routes.idle();
 let state=(await req(url)).data;
 check('image and two ordered references survive caption failure',()=>{assert.equal(imageCalls,1);assert.equal(state.status,'error');assert(state.result.image);assert.equal(state.result.caption,'');});
 const image=await fetch(base+state.result.image,{headers:{'x-creator-token':'admin'}});assert.equal(image.status,200);
 badCaption=false;await req(url+'/retry',{});await routes.idle();state=(await req(url)).data;
 check('caption-only retry preserves generated image',()=>{assert.equal(state.status,'done');assert.equal(imageCalls,1);assert.equal(state.result.caption,'کرم آزمایشی از برند تست.');});
 await req(url+'/fields',{fields:{price:'۲۵۰ هزار تومان'}});await req(url+'/render',{});await routes.idle();assert.equal(imageCalls,1);
 await req(url+'/finish',{});uncertain=true;
 const e2=(await req('/api/content',{imageTemplate:'blue-splash'})).data,u2='/api/content/'+e2.id,p2=await send(photo);
 await req(u2+'/photo',{upload:p2.id});await req(u2+'/submit',{});await routes.idle();state=(await req(u2)).data;
 check('ambiguous products ask with none-of-the-above',()=>{assert.equal(state.status,'awaiting');assert.equal(state.question.choices.at(-1).id,'none');assert.equal(imageCalls,1);});
 uncertain=false;await req(u2+'/choice',{questionId:state.question.id,choiceId:state.question.choices[0].id});await routes.idle();
 check('clarification continues straight to generation',()=>{assert.equal(db.contents.at(-1).status,'done');assert.equal(imageCalls,2);});
 await req(u2+'/finish',{});
 for(const scenario of [
  {text:'فقط تیشرت و شلوار عکس خودم جایگزین شود؛ فرد و ژست قالب ثابت بماند.',names:['پیراهن مشکی','شلوار آبی']},
  {text:'ساندویچ خودم جایگزین شود؛ بقیه صحنه ثابت بماند.',names:['ساندویچ']}
 ]){
  productFixture=scenario.names.map(name=>({name,brand:'',visibleText:[]}));
  const draft=(await req('/api/content',{imageTemplate:'wrist-window-light'})).data,route='/api/content/'+draft.id;
  const photoToken=await send(photo);await req(route+'/photo',{upload:photoToken.id});
  const configuredModel=process.env.GAPGPT_IMAGE_MODEL;process.env.GAPGPT_IMAGE_MODEL='regression-image-model';
  const before=imageCalls;await req(route+'/submit',{text:scenario.text});await routes.idle();const result=(await req(route)).data;
  check('scoped replacement instructions reach recognition and a fresh image request',()=>{
   assert.equal(result.status,'done');assert.equal(lastImageSpec.model,'regression-image-model');assert.equal(imageCalls,before+1);assert.equal(lastAnalysisBrief,scenario.text);
   const sent=JSON.parse(lastImageSpec.prompt.split('SUPPLEMENTARY_DATA=')[1]);assert.equal(sent.brief,scenario.text);
   assert.deepEqual(sent.selectedProducts.map(p=>p.name),scenario.names);
   assert.match(lastImageSpec.prompt,/explicit preservation constraint/);
  });
  if(configuredModel===undefined)delete process.env.GAPGPT_IMAGE_MODEL;else process.env.GAPGPT_IMAGE_MODEL=configuredModel;
  if(scenario.names.length===1){
   const text='پس‌زمینه روشن‌تر باشد.';
   assert.equal((await req(route+'/revise',{text})).status,202);
   await routes.idle();
   const revised=(await req(route)).data;
   assert.equal(revised.status,'done');
   assert.deepEqual(revised.versions.map(version=>version.id),[result.result.id,revised.result.id]);
   assert.equal(revised.result.revision,text);
   assert.match(lastImageSpec.prompt,/previous advertisement/);
   const voiceToken=await send(voice);
   assert.equal((await req(route+'/voice',{upload:voiceToken.id})).status,202);
   await routes.idle();
   const spoken=(await req(route)).data;
   assert.equal(spoken.status,'done');
   assert.deepEqual(spoken.versions.map(version=>version.id),[result.result.id,revised.result.id,spoken.result.id]);
   assert.match(spoken.result.revision,/کپشن صمیمی/);
   assert.equal((await req(route+'/render',{regenerate:true})).status,202);
   await routes.idle();
   const regenerated=(await req(route)).data;
   check('text, voice, and regeneration append versions in order',()=>{
    assert.equal(regenerated.status,'done');
    assert.deepEqual(regenerated.versions.map(version=>version.id),[result.result.id,revised.result.id,spoken.result.id,regenerated.result.id]);
   });
  }
  await req(route+'/finish',{});
 }
 check('caption regressions reject OCR prose and invented order routes',()=>{assert.throws(()=>validatePersianCaption('با عبارت ULTRA PROTECTION روی بسته‌بندی'));assert.throws(()=>validatePersianCaption('برای سفارش پیام بدهید.'));assert.equal(validatePersianCaption('کرم دست تست.'),'کرم دست تست.');});

 const listing=await fetch(base+'/api/content',{headers:{'x-creator-token':'admin'}});const cookie=listing.headers.get('set-cookie').split(';')[0];assert.match(cookie,/creator_content=/);
 const contents=await listing.json();const rendered=contents.find(e=>e.result);assert(rendered);
 const imageUrl=rendered.result.image;
 const firstImage=await fetch(base+imageUrl,{headers:{cookie}});assert.equal(firstImage.status,200);assert.equal(firstImage.headers.get('content-type'),'image/png');
 for(const format of ['webp','jpeg']){const download=await fetch(base+imageUrl+'&download=1&format='+format,{headers:{cookie}});assert.equal(download.status,200);const bytes=Buffer.from(await download.arrayBuffer());assert(format==='webp'?bytes.toString('ascii',8,12)==='WEBP':bytes[0]===255&&bytes[1]===216);}
 check('first-load cookie authenticates images and real WebP/JPEG downloads',()=>{});
 const logoUpload=await send(photo);const logo=await req('/api/content/logos',{upload:logoUpload.id,name:'لوگوی تست'});assert.equal(logo.status,201);const logos=await req('/api/content/logos');assert(logos.data.some(l=>l.id===logo.data.id));assert.equal((await fetch(base+logo.data.image,{headers:{cookie}})).status,200);assert.equal((await fetch(base+logo.data.image,{headers:{'x-creator-token':'u'}})).status,404);
 check('logos persist with owner-only media access',()=>{});

 const logoContent=(await req('/api/content',{imageTemplate:rendered.templateId})).data;const logoRoute='/api/content/'+logoContent.id;const sourceUpload=await send(photo);await req(logoRoute+'/photo',{upload:sourceUpload.id});await req(logoRoute+'/submit',{text:'',options:{logoId:logo.data.id,transparent:false}});await routes.idle();const logoResult=(await req(logoRoute)).data;assert.equal(logoResult.status,'done');assert(db.contents.find(e=>e.id===logoContent.id).output.logoApplied);await req(logoRoute+'/finish',{});
 check('selected saved logo is composited into the generated image',()=>{});
 const transparentContent=(await req('/api/content',{imageTemplate:rendered.templateId})).data;const transparentRoute='/api/content/'+transparentContent.id;const transparentUpload=await send(photo);await req(transparentRoute+'/photo',{upload:transparentUpload.id});await req(transparentRoute+'/submit',{text:'',options:{transparent:true}});await routes.idle();const rejected=(await req(transparentRoute)).data;assert.equal(lastImageSpec.transparent,true);assert.equal(rejected.status,'error');assert.equal(rejected.result,null);
 check('opaque provider output is never published as transparent',()=>{});

 assert.equal((await req('/api/admin/content/caption-templates',undefined,'u')).status,403);
 const capBody={name:'قالب آموزشی',description:'توضیح کاربردی و مرحله‌بندی روشن',example:'ابتدا محصول را معرفی کنید. سپس ویژگی‌های واقعی آن را بخوانید.',prompt:'Write a Persian educational caption with an introduction and two factual points; never invent product claims.',active:true};
 assert.equal((await req('/api/admin/content/caption-templates',capBody,'u')).status,403);
 const createdCap=await req('/api/admin/content/caption-templates',capBody);assert.equal(createdCap.status,201);const capId=createdCap.data.template.id;
 const picked=contentSelection({imageTemplate:rendered.templateId,captionTemplate:capId});assert.equal(picked.caption.prompt,capBody.prompt);
 const publicCaps=(await req('/api/content/catalog')).data.captionTemplates;const publicCap=publicCaps.find(t=>t.id===capId);assert.equal(publicCap.example,capBody.example);assert.equal(publicCap.prompt,undefined);
 const editedCap=await req('/api/admin/content/caption-templates/'+capId,{...capBody,name:'قالب آموزشی جدید',active:false},'admin','PUT');assert.equal(editedCap.data.template.version,2);assert.equal(picked.caption.name,capBody.name);
 assert(!(await req('/api/content/catalog')).data.captionTemplates.some(t=>t.id===capId));assert.throws(()=>contentSelection({imageTemplate:rendered.templateId,captionTemplate:capId}));
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'db.json'),'utf8')).captionTemplates.records[capId].versions.length,2);
 check('caption admin authorization, public examples, version snapshots and deactivation persist',()=>{});
 console.log(`${checks} reference workflow checks passed; zero paid calls`);
}finally{server.close();}
