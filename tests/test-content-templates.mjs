// Bounded catalog/admin checks only: local fixtures, no provider/network calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';

const testDir=path.resolve('data/test-out/content-templates-'+crypto.randomUUID());
process.env.DATA_DIR=testDir;
const {initContentTemplates,getContentCatalog,contentSelection,templateReferencePath,registerContentTemplateRoutes}=await import('../src/content/content-catalog.js');
const {uploadRoutes}=await import('../src/media/uploads.js');
let db={uploads:{}},saves=0;const save=()=>{saves++;fs.writeFileSync(path.join(testDir,'fixture-db.json'),JSON.stringify(db));};
await initContentTemplates({db,save});
const catalog=getContentCatalog();assert.equal(catalog.imageTemplates.length,3);
assert.ok(catalog.imageTemplates.every(t=>!t.reference&&!t.original&&!t.prompt&&!t.provider&&!t.contextSelectors));
const selected=contentSelection({imageTemplate:'blue-splash'});
assert.ok(selected.caption&&selected.format);assert.equal(selected.image.contextSelectors,undefined);assert.equal(selected.image.inputs.maxProducts,1);
assert.ok(!selected.image.fields.some(f=>f.options));
const reference=templateReferencePath(selected.image);assert.ok(path.isAbsolute(reference));assert.ok(reference.endsWith('.png'));assert.notEqual(reference,path.resolve('public/templates/blue-splash/sample.webp'));
assert.throws(()=>templateReferencePath({...selected.image,reference:{...selected.image.reference,file:'../../secret'}}));
assert.throws(()=>contentSelection({imageTemplate:'missing'}));assert.throws(()=>contentSelection({imageTemplate:'blue-splash',format:'missing'}));
const app=express();app.use(express.json());
const requireUser=(req,res,next)=>{const id=req.get('x-user');if(!id)return res.sendStatus(401);req.user={id};next();};
const requireAdmin=[requireUser,(req,res,next)=>req.user.id==='admin'?next():res.sendStatus(403)];
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
uploadRoutes(app,{db,save,requireUser,wrap,maxBytes:25*1048576});
await registerContentTemplateRoutes(app,{db,save,requireUser,requireAdmin,wrap});
app.use((error,_req,res,_next)=>res.status(error.status||500).json({error:error.message}));
const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
async function request(url,{method='GET',body,user='admin',headers={}}={}){
 const res=await fetch(base+url,{method,headers:{...(user?{'x-user':user}:{}),...(body&&!(body instanceof Buffer)?{'Content-Type':'application/json'}:{}),...headers},body:body instanceof Buffer?body:body?JSON.stringify(body):undefined});
 const text=await res.text();return {status:res.status,body:res.headers.get('content-type')?.includes('application/json')?JSON.parse(text):text};
}
async function upload(bytes,user='admin'){
 const started=await request('/api/uploads',{method:'POST',user,body:{key:crypto.randomBytes(16).toString('hex'),size:bytes.length}});assert.equal(started.status,200);
 const sent=await request('/api/uploads/'+started.body.id,{method:'PUT',user,body:bytes,headers:{'Content-Type':'application/octet-stream','Upload-Offset':'0'}});assert.equal(sent.status,200);assert.equal(sent.body.done,true);return started.body.id;
}
try{
 const endpoint='/api/admin/content/templates';
 assert.equal((await request(endpoint,{user:null})).status,401);
 assert.equal((await request(endpoint,{user:'ordinary'})).status,403);
 assert.equal((await request(endpoint,{method:'POST',user:'ordinary',body:{}})).status,403);
 assert.equal((await request(endpoint+'/blue-splash',{method:'PUT',user:'ordinary',body:{active:false}})).status,403);
 const source=fs.readFileSync('public/templates/blue-splash/sample.webp');
 const token=await upload(source),foreign=await upload(source,'ordinary');
 const response=await request(endpoint,{method:'POST',body:{items:[{upload:token,name:'قالب تازه',tags:['قابل جستجو','آب','آب']},{upload:foreign,name:'غیرمجاز',tags:[]},{upload:'../../file',name:'مسیر',tags:[]}]}});
 assert.equal(response.status,200);assert.deepEqual(response.body.results.map(r=>r.ok),[true,false,false]);
 const created=response.body.results[0].template;assert.equal(created.version,1);assert.equal(created.inputs.maxProducts,3);assert.deepEqual(created.tags,['قابل جستجو','آب']);
 assert.ok(getContentCatalog().imageTemplates.find(t=>t.id===created.id&&t.tags.includes('قابل جستجو')));
 const snapshot=contentSelection({imageTemplate:created.id}).image,immutable=templateReferencePath(snapshot),before=fs.readFileSync(immutable);
 const thumb=await fetch(base+created.sample);assert.equal(thumb.status,200);assert.match(thumb.headers.get('content-type'),/webp/);const thumbBytes=Buffer.from(await thumb.arrayBuffer());assert.notDeepEqual(thumbBytes,before);
 const updated=await request(endpoint+'/'+created.id,{method:'PUT',body:{name:'ویرایش شده',tags:['تازه'],active:false,maxProducts:2}});assert.equal(updated.status,200);assert.equal(updated.body.template.version,2);
 assert.equal(getContentCatalog().imageTemplates.some(t=>t.id===created.id),false);assert.throws(()=>contentSelection({imageTemplate:created.id}));assert.deepEqual(fs.readFileSync(templateReferencePath(snapshot)),before);
 assert.equal((await request(endpoint+'/'+created.id,{method:'PUT',body:{maxProducts:4}})).status,400);
 assert.equal((await request(endpoint+'/'+created.id,{method:'PUT',body:{tags:['']}})).status,400);
 assert.equal((await request(endpoint+'/'+created.id,{method:'PUT',body:{name:' '.repeat(3)}})).status,400);
 assert.equal((await request(endpoint+'/'+created.id,{method:'PUT',body:{reference:{file:'arbitrary'}}})).status,400);
 const badToken=await upload(Buffer.from('not an image; pretend this was image.png'));
 assert.equal((await request(endpoint,{method:'POST',body:{upload:badToken,name:'بد',tags:[]}})).status,400);
 const videoToken=await upload(Buffer.from('....ftypisom....this-is-video-not-image'));
 assert.equal((await request(endpoint,{method:'POST',body:{upload:videoToken,name:'ویدیو',tags:[]}})).status,400);
 const partial=await request('/api/uploads',{method:'POST',body:{key:crypto.randomBytes(16).toString('hex'),size:source.length}});
 assert.equal((await request(endpoint,{method:'POST',body:{upload:partial.body.id,name:'ناتمام',tags:[]}})).status,400);
 assert.equal((await request(endpoint,{method:'POST',body:{items:Array(21).fill({})}})).status,400);
 assert.equal((await request(endpoint,{method:'POST',body:{upload:token,name:'نام',tags:[],path:'C:/private'}})).status,400);
 // Reload the persisted records; initialization cannot reactivate, rewrite or duplicate versions.
 db=JSON.parse(fs.readFileSync(path.join(testDir,'fixture-db.json'),'utf8'));await initContentTemplates({db,save});
 assert.equal(db.contentTemplates.records[created.id].versions.length,2);assert.equal(db.contentTemplates.records[created.id].versions.at(-1).active,false);
 assert.equal(templateReferencePath(snapshot),immutable);assert.ok(saves>0);
 assert.equal(templateReferencePath({id:'blue-splash',version:1}),reference);
 const tamper=path.join(testDir,'content-templates','assets',snapshot.reference.sha256+'.png');
 // Only this generated isolated fixture is changed; actual user files are never read or removed.
 fs.appendFileSync(tamper,'corruption');assert.throws(()=>templateReferencePath(snapshot));
 console.log('PASS: seeded/durable catalog, default selection, immutable references, thumbnail separation, admin auth, upload ownership/completion, batch outcomes, metadata validation, inactive selection, reload and integrity checks.');
 console.log('Isolated fixtures retained at '+testDir);
}finally{await new Promise(resolve=>server.close(resolve));}
