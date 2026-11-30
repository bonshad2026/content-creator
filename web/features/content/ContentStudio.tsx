import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,Copy,Download,ImagePlus,LoaderCircle,LogOut,Mic,Plus,RefreshCw,Settings2,Trash2,X} from 'lucide-react';
import {api,fa,message,rel} from '../../api';
import {upload} from '../../upload';
import {Modal} from '../../components/Modal';
import {MediaPlayer} from '../../components/MediaPlayer';
import {Recorder} from '../../components/Recorder';
import {photoDraft} from '../../photo-draft';
import {TemplateAdminPage} from './TemplateAdminPage';
import {audioPeaks} from '../../recording';
import type {User} from '../../types';
import '../../content.css';
interface ImageTemplate{tags?:string[];description?:string;id:string;name:string;sample:string;active?:boolean;enabled?:boolean;inputs?:{maxProducts:number}}
interface Catalog{imageTemplates:ImageTemplate[]}
interface Content{id:string;templateId:string;templateSample?:string;name:string;status:string;stage:string|null;error?:string;needsNewImage?:boolean;imageDirty?:boolean;createdAt:number;completed:boolean;locked:boolean;brief:string;fields:Record<string,string>;fieldDefinitions:{id:string;label:string;maxLength:number;options?:{value:string;label:string}[]}[];hasPhoto:boolean;photo:string|null;question:{id:string;text:string;choices:{id:string;label:string}[]}|null;versions?:ContentVersion[];result:ContentVersion|null}
interface ContentVersion {id:string;image:string;caption:string;revision?:string}
const working=(e:Content)=>['analyzing','rendering','transcribing'].includes(e.status);
const go=(path:string)=>{location.hash=path;};
function ContentStatus({stage}:{stage:string|null}){const labels:Record<string,string>={queued:'در انتظار شروع',recognizing_product:'در حال شناخت محصول',creating_image:'در حال ساخت تصویر',receiving_image:'در حال دریافت تصویر',checking_image:'در حال بررسی تصویر',writing_caption:'در حال نوشتن کپشن',transcribing_voice:'در حال بررسی صدا'};return <div className="cc-status" role="status"><span className="typing-dots"><i/><i/><i/></span><span key={stage} className="cc-stage">{labels[stage||'queued']||'در حال بررسی'}</span></div>;}
export function searchTemplates(catalog:Catalog,query:string){
 const normalize=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u064b-\u065f\u0670\u200c]/g,'').replace(/\s+/g,' ').trim();
 const terms=normalize(query).split(' ').filter(Boolean);
 return catalog.imageTemplates.filter(t=>{
  if(t.active===false||t.enabled===false)return false;
  const text=normalize([t.name,t.description||'',...(t.tags||[])].join(' '));
  return terms.every(term=>text.includes(term)||text.replaceAll(' ','').includes(term));
 });
}
export function Wizard({catalog,onCreate}:{catalog:Catalog;onCreate:(data:Record<string,string>)=>Promise<void>}){
 const [query,setQuery]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const images=searchTemplates(catalog,query);
 return <section className="cc-wizard"><div className="cc-wizard-body"><h1>قالب عکس را انتخاب کن</h1><input className="cc-template-search" type="search" aria-label="جست‌وجوی قالب" placeholder="جست‌وجوی قالب…" value={query} onChange={e=>setQuery(e.target.value)}/><div className="cc-template-grid">{images.length?images.map(t=><button key={t.id} disabled={!!busy} className="cc-template" onClick={async()=>{setBusy(t.id);setError('');try{await onCreate({imageTemplate:t.id});}catch(e){setError(message(e));}finally{setBusy('');}}}><img src={rel(t.sample)} alt={'نمونهٔ قالب '+t.name}/><div><b>{t.name}</b>{busy===t.id?<LoaderCircle className="spin" size={18}/>:<ArrowLeft size={18}/>}</div></button>):<p className="empty-state">قالبی پیدا نشد.</p>}</div>{error&&<p className="error-text" role="alert">{error}</p>}</div></section>;
}
function VoiceInput({storageKey,onSend}:{storageKey:string;onSend:(file:File)=>Promise<void>}){
 const [file,setFile]=useState<File>(),[stream,setStream]=useState<MediaStream>(),[acquiring,setAcquiring]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState(''),[peaks,setPeaks]=useState<number[]>([]);
 const current=useRef<{recorder:MediaRecorder;stream:MediaStream;discard:boolean;timer:ReturnType<typeof setTimeout>}|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;void photoDraft.load(storageKey).then(f=>{if(alive.current&&f)setFile(f);}).catch(()=>{});return()=>{alive.current=false;if(current.current){if(current.current.recorder.state!=='inactive')current.current.recorder.stop();current.current.stream.getTracks().forEach(t=>t.stop());clearTimeout(current.current.timer);}};},[storageKey]);
 useEffect(()=>{if(!file){setPreview('');return;}const url=URL.createObjectURL(file);setPreview(url);void audioPeaks(file).then(r=>{if(r)setPeaks(r.peaks);});return()=>URL.revokeObjectURL(url);},[file]);
 const stop=(discard=false)=>{if(!current.current)return;current.current.discard=discard;if(current.current.recorder.state!=='inactive')current.current.recorder.stop();current.current.stream.getTracks().forEach(t=>t.stop());};
 const start=async()=>{setError('');setAcquiring(true);try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('ضبط صدا به HTTPS نیاز دارد؛ می‌توانی توضیح را بنویسی.');const s=await navigator.mediaDevices.getUserMedia({audio:true,video:false});if(!alive.current){s.getTracks().forEach(t=>t.stop());return;}const chunks:Blob[]=[];const type=['audio/webm;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));const r=new MediaRecorder(s,{...(type?{mimeType:type}:{}),audioBitsPerSecond:96000});const record={recorder:r,stream:s,discard:false,timer:setTimeout(()=>stop(),90000)};current.current=record;r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};r.onstop=()=>{clearTimeout(record.timer);s.getTracks().forEach(t=>t.stop());if(!record.discard&&chunks.length){const f=new File(chunks,'توضیح.'+(r.mimeType.includes('mp4')?'m4a':'webm'),{type:r.mimeType});void photoDraft.save(storageKey,f).catch(()=>{});if(alive.current)setFile(f);}if(alive.current)setStream(undefined);current.current=null;};r.start(1000);setStream(s);}catch(e){setError(message(e));}finally{if(alive.current)setAcquiring(false);}};
 return <div className="stack">{stream||acquiring?<Recorder stream={stream} acquiring={acquiring} onStop={()=>stop()} onCancel={()=>stop(true)}/>:<>{preview&&<MediaPlayer src={preview} kind="audio" peaks={peaks}/>}<input aria-label="انتخاب فایل صوتی" type="file" accept="audio/*" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f){setFile(f);void photoDraft.save(storageKey,f).catch(()=>{});}}}/><div className="cc-options"><button className="button ghost" disabled={busy} onClick={()=>void start()}><Mic size={18}/>{file?'ضبط دوباره':'ضبط صدا'}</button>{file&&<><button className="button ghost" disabled={busy} onClick={()=>{setFile(undefined);void photoDraft.clear(storageKey);}}><Trash2 size={18}/>لغو</button><button className="button" disabled={busy} onClick={async()=>{setBusy(true);try{await onSend(file);await photoDraft.clear(storageKey);}catch(e){setError(message(e));}finally{if(alive.current)setBusy(false);}}}>{busy?<LoaderCircle className="spin" size={18}/>:null}استفاده از توضیح</button></>}</div></>}{error&&<p className="error-text" role="alert">{error}</p>}</div>;
}
export function ContentStudio({user,onLogout}:{user:User;onLogout:()=>void}){
 const [route, setRoute] = useState(location.hash);
 const [checkedCreateRoute,setCheckedCreateRoute]=useState('');
 const [catalog, setCatalog] = useState<Catalog>();
 const [items, setItems] = useState<Content[]>([]);
 const [edit, setEdit] = useState<Content>();

 const [brief, setBrief] = useState('');
 const [revision,setRevision]=useState('');
 const [fields, setFields] = useState<Record<string, string>>({});
 const [drawer, setDrawer] = useState<'voice' | 'fields' | 'discard' | 'regenerate' | null>(null);

 const [busy, setBusy] = useState(false);
 const [progress, setProgress] = useState('');
 const [error, setError] = useState('');
 const [copied, setCopied] = useState(false);
 const input=useRef<HTMLInputElement>(null),listRef=useRef<HTMLDivElement>(null),nearBottom=useRef(true),voicePending=useRef(false);
 useEffect(()=>{if(route==='#/create')void api<Catalog>('/api/content/catalog').then(setCatalog).catch(e=>setError(message(e)));},[route]);
 const id=route.match(/^#\/content\/([\w-]+)/)?.[1],key=`content:${user.phone}:${id||''}`;
 const refresh=async()=>setItems(await api<Content[]>('/api/content'));
 useEffect(()=>{const f=()=>{setRoute(location.hash);setError('');setDrawer(null);setRevision('');};window.addEventListener('hashchange',f);void api<Catalog>('/api/content/catalog').then(setCatalog).catch(e=>setError(message(e)));if(!['#/create','#/wizard'].includes(location.hash))void refresh().catch(e=>setError(message(e)));return()=>window.removeEventListener('hashchange',f);},[]);
 useEffect(()=>{if(!id){setEdit(undefined);void refresh().catch(()=>{});return;}let live=true,loaded=false,wasVoice=false;const get=()=>api<Content>(`/api/content/${id}`).then(e=>{if(live){setEdit(e);if(!e.locked&&(!loaded||(wasVoice||voicePending.current)&&e.status!=='transcribing')){let local='';try{local=localStorage.getItem(key+':brief')||'';}catch{}const fromVoice=wasVoice||voicePending.current;setBrief(fromVoice?e.brief:local||e.brief);if(fromVoice&&e.status!=='transcribing'){voicePending.current=false;try{localStorage.setItem(key+':brief',e.brief);}catch{}}}loaded=true;wasVoice=e.status==='transcribing';}}).catch(e=>{if(live)setError(message(e));});void get();const timer=setInterval(()=>{if(!document.hidden)void get();},2500);const focus=()=>void get();window.addEventListener('focus',focus);return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',focus);};},[id,key]);
 useEffect(()=>{if(nearBottom.current)listRef.current?.scrollTo({top:listRef.current.scrollHeight,behavior:'smooth'});},[edit?.status,edit?.stage,edit?.photo,edit?.result?.id,edit?.question?.id]);
 const act=async(path:string,body:unknown={})=>{setError('');setBusy(true);try{const e=await api<Content>(`/api/content/${id}/${path}`,{method:'POST',body});setEdit(e);return e;}catch(e){setError(message(e));throw e;}finally{setBusy(false);}};
 const attach=async(file:File,kind:'photo'|'voice')=>{setBusy(true);setError('');try{if(file.type.startsWith('video/'))throw Error('ویدیو پذیرفته نمی‌شود؛ عکس محصول بفرست.');setProgress(kind==='photo'?'در حال ارسال عکس':'در حال ارسال صدا');const ctl=new AbortController();const saved=await upload(file,ctl.signal,n=>setProgress(`در حال ارسال · ${fa(Math.min(100,Math.round(n/file.size*100)))}٪`));const e=await api<Content>(`/api/content/${id}/${kind}`,{method:'POST',body:{upload:saved,...(kind==='voice'?{text:edit?.locked?revision:brief}:{})},timeout:120000});if(kind==='voice'){if(edit?.locked)setRevision('');else voicePending.current=true;}setEdit(e);setDrawer(null);}catch(e){setError(message(e));throw e;}finally{setBusy(false);setProgress('');}};
 const copy=async(text:string)=>{try{if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(text);else{const el=document.createElement('textarea');el.value=text;el.style.position='fixed';el.style.opacity='0';document.body.appendChild(el);el.select();const success=document.execCommand('copy');el.remove();if(!success)throw Error('کپی انجام نشد.');}setCopied(true);setTimeout(()=>setCopied(false),2000);}catch(e){setError(message(e));}};
 const active=items.find(e=>!e.completed);
 const creating=route==='#/create'||route==='#/wizard';
 useEffect(()=>{
   if(!creating){
     setCheckedCreateRoute('');
     return;
   }
   let live=true;
   void api<Content[]>('/api/content').then(contents=>{
     if(!live)return;
     setItems(contents);
     setCheckedCreateRoute(route);
   }).catch(error=>{if(live)setError(message(error));});
   return()=>{live=false;};
 },[creating,route]);

 async function discardDraft(draft:Content) {
   setBusy(true);
   setError('');
   try {
     await api(`/api/content/${draft.id}/discard`,{method:'POST',body:{confirm:true}});
     setItems(contents=>contents.filter(content=>content.id!==draft.id));
   } catch(error) {
     setError(message(error));
   } finally {
     setBusy(false);
   }
 }

 const createContent=checkedCreateRoute!==route
   ? !error&&<LoaderCircle className="spin"/>
   : active
     ? <Modal title="پیش‌نویس داری" onClose={()=>go('#/home')} busy={busy}>
         <p>می‌خواهی «{active.name}» را ادامه بدهی یا آن را حذف کنی و محتوای تازه بسازی؟</p>
         <div className="cc-options">
           <button className="button" disabled={busy} onClick={()=>go(`#/content/${active.id}`)}>ادامهٔ پیش‌نویس</button>
           <button className="button ghost" disabled={busy} onClick={()=>void discardDraft(active)}>حذف پیش‌نویس و ساخت جدید</button>
         </div>
         {error&&<p className="error-text" role="alert">{error}</p>}
       </Modal>
     : catalog?<Wizard catalog={catalog} onCreate={async value=>{
         const content=await api<Content>('/api/content',{method:'POST',body:value});
         await refresh();
         go(`#/content/${content.id}`);
       }}/>:<LoaderCircle className="spin"/>;
 const canRevise=!!edit?.result&&!edit.question&&!edit.completed;
 const versions=edit?.versions?.length?edit.versions:edit?.result?[edit.result]:[];
 const createTab=!!id||!['#/history','#/admin'].includes(route);
 return <div className={`cc-app ${id?'cc-chat':''}`}><header className="cc-header"><a href="#/home" className="cc-brand">محتواساز<span>تولید محتوای محصول</span></a><nav><a href="#/create" className="cc-create-link" aria-current={createTab?"page":undefined}><Plus size={17}/>تولید محتوا</a><a href="#/history" aria-current={route==='#/history'?"page":undefined}>محتواهای من</a>{user.admin&&<a href="#/admin" aria-current={route==='#/admin'?"page":undefined}>قالب‌ها</a>}<button className="icon-button" aria-label="خروج" onClick={onLogout}><LogOut size={19}/></button></nav></header>
 {!id?<main className={`cc-main ${route==='#/create'||route==='#/wizard'?'cc-setup':''}`}>{error&&<p className="error-text" role="alert">{error}</p>}{route==='#/admin'&&user.admin?<TemplateAdminPage/>:creating?createContent:<><div className="cc-page-heading"><div><span>{route==='#/history'?'آرشیو محتوا':'سلام '+user.name}</span><h1>{route==='#/history'?'محتواهای من':'یک عکس؛ یک محتوای تازه.'}</h1></div><a href="#/create" className="button"><Plus size={18}/>تولید محتوا</a></div>{active&&<a className="cc-draft" href={`#/content/${active.id}`}><b>ادامهٔ {active.name}</b><ArrowLeft size={18}/></a>}<div className="cc-history">{items.filter(e=>e.completed||e.result).map(e=><a key={e.id} href={`#/content/${e.id}`}>{e.result&&<img src={rel(e.result.image)} alt={e.name}/>}<div><b>{e.name}</b><span>{new Date(e.createdAt).toLocaleDateString('fa-IR')}</span></div></a>)}</div>{!items.length&&<div className="empty-state"><ImagePlus size={40}/><p>اولین محتوایت را بساز.</p></div>}</>}</main>:!edit?<main className="cc-main">{error?<p role="alert">{error}</p>:<LoaderCircle className="spin"/>}</main>:<><div className="cc-chat-heading"><a href="#/home" className="icon-button" aria-label="بازگشت"><ArrowRight size={20}/></a><div><b>{edit.name}</b><span>تصویر و کپشن</span></div>{!edit.completed&&<button className="icon-button" aria-label="لغو ادیت" disabled={busy||working(edit)} onClick={()=>setDrawer('discard')}><Trash2 size={19}/></button>}</div><div className="cc-messages" ref={listRef} onScroll={e=>{const el=e.currentTarget;nearBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<130;}}>
 <section className="cc-source-pair" aria-label="قالب و عکس محصول"><figure className="cc-source-card cc-template-reference"><figcaption>قالب انتخاب‌شده</figcaption><div className="cc-source-frame">{(edit.templateSample||catalog?.imageTemplates.find(t=>t.id===edit.templateId)?.sample)&&<img src={rel(edit.templateSample||catalog!.imageTemplates.find(t=>t.id===edit.templateId)!.sample)} alt={"قالب انتخاب‌شده: "+edit.name}/>}</div><span className="cc-source-name">{edit.name}</span></figure><figure className="cc-source-card cc-product-source"><figcaption>عکس محصول شما</figcaption><button className="cc-source-frame cc-photo-picker" aria-label={edit.hasPhoto?"تغییر عکس محصول":"انتخاب عکس محصول"} disabled={edit.completed||busy||working(edit)} onClick={()=>input.current?.click()}>{edit.photo?<><img src={rel(edit.photo)} alt="عکس محصول شما"/>{!edit.completed&&<span className="cc-photo-change"><ImagePlus size={17}/>تغییر عکس</span>}</>:<span className="cc-photo-empty"><Plus size={52} strokeWidth={1.3}/><span>انتخاب عکس محصول</span></span>}</button></figure></section>{edit.hasPhoto&&!edit.locked&&!working(edit)&&<div className="cc-bubble cc-assistant">عکس رسید؛ توضیح اختیاری است. «تولید محتوا» را بزن.</div>}{edit.locked&&edit.brief&&<div className="cc-bubble cc-user">{edit.brief}</div>}{edit.question&&!working(edit)&&<div className="cc-bubble cc-assistant"><p>{edit.question.text}</p><div className="cc-choice-scroll">{edit.question.choices.map(c=><button key={c.id} disabled={busy} onClick={()=>void act('choice',{questionId:edit.question!.id,choiceId:c.id}).catch(()=>{})}>{c.label}</button>)}</div><button className="text-button" disabled={busy} onClick={()=>input.current?.click()}>ارسال عکس واضح‌تر</button></div>}
 {edit.status==='ready'&&!edit.question&&!edit.result&&<div className="cc-bubble cc-assistant"><p>{edit.fields.productName||'محصول'} آمادهٔ ساخت است.</p><button className="button" disabled={busy} onClick={()=>void act('render').catch(()=>{})}>ساخت تصویر و کپشن<ArrowLeft size={18}/></button><button className="text-button" onClick={()=>{setFields(edit.fields);setDrawer('fields');}}>اصلاح اطلاعات</button></div>}
 {versions.map((version,index)=><section className="cc-version" key={version.id}>{version.revision&&<div className="cc-bubble cc-user">{version.revision}</div>}<article className="cc-result" aria-label={`نسخهٔ ${fa(index+1)}`}><strong>نسخهٔ {fa(index+1)}</strong><img src={rel(version.image)} alt="تصویر تولیدشده"/><div className="cc-result-actions"><a className="button" href={rel(version.image+'&download=1')} download><Download size={17}/>دانلود تصویر</a>{version.id===edit.result?.id&&!edit.completed&&<button className="button ghost" disabled={busy||working(edit)} onClick={()=>{setFields(edit.fields);setDrawer('fields');}}><Settings2 size={17}/>اصلاح اطلاعات</button>}</div><div className="cc-caption">{version.caption||'تصویر آماده است؛ کپشن هنوز آماده نشده.'}</div>{version.id===edit.result?.id&&edit.completed&&<div className="cc-result-actions"><button className="button ghost" disabled={busy} onClick={()=>void act('reopen').catch(()=>{})}><Settings2 size={17}/>اصلاح محتوا</button></div>}<div className="cc-result-actions"><button className="button ghost" disabled={!version.caption} onClick={()=>void copy(version.caption)}>{copied?<Check size={17}/>:<Copy size={17}/>}کپی کپشن</button>{version.caption&&<a className="button ghost" href={rel(`/api/content/${edit.id}/caption?v=${version.id}`)} download><Download size={17}/>دانلود متن</a>}</div>{version.id===edit.result?.id&&!edit.completed&&!working(edit)&&<div className="cc-result-actions"><button className="button ghost" disabled={busy} onClick={()=>setDrawer('regenerate')}><RefreshCw size={17}/>ساخت دوبارهٔ تصویر</button>{edit.status==='ready'?<button className="button" disabled={busy} onClick={()=>{if(edit.imageDirty)setDrawer('regenerate');else void act('render').catch(()=>{});}}>{edit.imageDirty?'به‌روزرسانی تصویر':'به‌روزرسانی کپشن'}</button>:edit.status==='done'&&<button className="button" disabled={busy} onClick={()=>void act('finish').then(()=>go('#/history')).catch(()=>{})}>ذخیره و پایان<Check size={17}/></button>}</div>}</article></section>)}
 {working(edit)&&<div className="cc-bubble cc-assistant"><ContentStatus stage={edit.stage}/></div>}
 {(error||edit.error)&&<div className="cc-bubble cc-assistant error-text" role="alert">{error||edit.error}{edit.status==='error'&&<button className="button ghost" disabled={busy} onClick={()=>{if(edit.needsNewImage)setDrawer('regenerate');else void act('retry').catch(()=>{});}}>{edit.needsNewImage?'ساخت دوبارهٔ تصویر':'تلاش دوباره'}</button>}</div>}{progress&&<div className="cc-status" role="status"><LoaderCircle size={17} className="spin"/>{progress}</div>}</div>
 {!edit.completed&&<footer className="cc-composer">{!edit.locked?<><button className="icon-button cc-voice-button" aria-label="توضیح صوتی" title="توضیح صوتی" disabled={busy||working(edit)} onClick={()=>setDrawer('voice')}><Mic size={23}/></button><textarea aria-label="توضیح اختیاری" placeholder="توضیح اختیاری…" maxLength={1500} value={brief} disabled={busy||working(edit)} onChange={e=>{setBrief(e.target.value);try{localStorage.setItem(key+':brief',e.target.value);}catch{}}}/><button className="button" disabled={!edit.hasPhoto||busy||working(edit)} onClick={()=>void act('submit',{text:brief}).then(()=>{try{localStorage.removeItem(key+':brief');}catch{}}).catch(()=>{})}>تولید محتوا<ArrowLeft size={17}/></button></>:canRevise?<><button className="icon-button cc-voice-button" aria-label="اصلاح صوتی" disabled={busy||working(edit)} onClick={()=>setDrawer('voice')}><Mic size={23}/></button><textarea aria-label="درخواست اصلاح" placeholder="برای نسخهٔ بعد چه چیزی تغییر کند؟" maxLength={1500} value={revision} disabled={busy||working(edit)} onChange={event=>setRevision(event.target.value)}/><button className="button" disabled={!revision.trim()||busy||working(edit)} onClick={()=>void act('revise',{text:revision}).then(()=>setRevision('')).catch(()=>{})}>ارسال اصلاح<ArrowLeft size={17}/></button></>:<><button className="button ghost" disabled={busy||working(edit)} onClick={()=>input.current?.click()}><ImagePlus size={17}/>تغییر عکس</button><button className="button ghost" disabled={busy||working(edit)} onClick={()=>{setFields(edit.fields);setDrawer('fields');}}><Settings2 size={17}/>اطلاعات محصول</button></>}</footer>}
 <input hidden ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="انتخاب عکس محصول" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void attach(f,'photo').catch(()=>{});}}/>
 {drawer==='voice'&&<Modal title="توضیح صوتی · حداکثر ۹۰ ثانیه" sheet busy={busy} onClose={()=>setDrawer(null)}><VoiceInput storageKey={key+':voice'} onSend={f=>attach(f,'voice')}/></Modal>}
 {drawer==='fields'&&<Modal title="اطلاعات محصول" onClose={()=>setDrawer(null)} busy={busy}><form className="cc-fields" onSubmit={e=>{e.preventDefault();void act('fields',{fields}).then(()=>setDrawer(null)).catch(()=>{});}}>{edit.fieldDefinitions.map(f=><label key={f.id}>{f.label}{f.options?<div className="cc-options">{f.options.map(o=><button type="button" key={o.value} className={fields[f.id]===o.value?'selected':''} onClick={()=>setFields(v=>({...v,[f.id]:o.value}))}>{o.label}</button>)}</div>:<input value={fields[f.id]||''} maxLength={f.maxLength} onChange={e=>setFields(v=>({...v,[f.id]:e.target.value}))}/>}</label>)}<button className="button" disabled={busy}>ذخیره اطلاعات</button>{error&&<p className="error-text" role="alert">{error}</p>}</form></Modal>}
 {(drawer==='discard'||drawer==='regenerate')&&<Modal title={drawer==='discard'?'این ادیت لغو شود؟':'تصویر دوباره ساخته شود؟'} busy={busy} onClose={()=>setDrawer(null)}>{drawer==='regenerate'&&<p>این کار یک تصویر تازه می‌سازد و اعتبار مصرف می‌کند.</p>}<div className="cc-options"><button className="button ghost" onClick={()=>setDrawer(null)}>بازگشت</button><button className="button" disabled={busy} onClick={()=>{if(drawer==='discard')void act('discard',{confirm:true}).then(()=>go('#/home')).catch(()=>{});else void act('render',{regenerate:true}).then(()=>setDrawer(null)).catch(()=>{});}}>{drawer==='discard'?'لغو ادیت':'ساخت دوباره'}</button></div>{error&&<p className="error-text">{error}</p>}</Modal>}
 </>}</div>;
}
