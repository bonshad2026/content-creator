import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ImagePlus,LoaderCircle,Save,Search,Upload,X} from 'lucide-react';
import {Modal} from '../../components/Modal';
import {api,message,rel,uid} from '../../api';
import {upload} from '../../upload';
interface Template {id:string;version:number;name:string;tags:string[];active:boolean;sample:string;inputs:{maxProducts:number}}
interface Pending {id:string;file:File;preview:string;name:string;tags:string;state:'ready'|'uploading'|'done'|'error';progress:number;error?:string}
const tagsOf=(s:string)=>[...new Set(s.split(/[,،\n]/).map(t=>t.trim()).filter(Boolean))];
const normalizeSearch = (text: string) => text.normalize('NFKC').toLowerCase()
  .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064b-\u065f\u0670\u200c]/g, '');

function TemplateEditor({template,onClose,onSaved}:{
  template:Template; onClose:()=>void; onSaved:(updated:Template)=>void;
}) {
  const [name, setName] = useState(template.name);
  const [tags, setTags] = useState(template.tags.join('، '));
  const [active, setActive] = useState(template.active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api<{template:Template}>('/api/admin/content/templates/'+template.id, {
        method:'PUT', body:{name,tags:tagsOf(tags),active},
      });
      onSaved(result.template);
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={template.name} onClose={onClose} busy={busy}>
    <form className="cc-admin-template" onSubmit={save}>
      <img src={rel(template.sample)} alt={template.name}/>
      <div className="cc-fields">
        <label>نام قالب<input value={name} maxLength={120} required disabled={busy} onChange={event=>setName(event.target.value)}/></label>
        <label>تگ‌ها<input value={tags} disabled={busy} onChange={event=>setTags(event.target.value)}/></label>
        <label className="cc-checkbox"><input type="checkbox" checked={active} disabled={busy} onChange={event=>setActive(event.target.checked)}/>نمایش در فهرست قالب‌ها</label>
        <button className="button" disabled={busy}>{busy?<LoaderCircle className="spin" size={16}/>:<Save size={16}/>}ذخیره</button>
        {error&&<p className="error-text" role="alert">{error}</p>}
      </div>
    </form>
  </Modal>;
}
export function TemplateAdminPage(){
 const [templates,setTemplates]=useState<Template[]>([]),[pending,setPending]=useState<Pending[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);const input=useRef<HTMLInputElement>(null),items=useRef(pending);items.current=pending;
 const [query,setQuery]=useState('');
 const [selected,setSelected]=useState<Template|null>(null);
 const [loaded,setLoaded]=useState(false);
 const terms=normalizeSearch(query).split(/\s+/).filter(Boolean);
 const visibleTemplates=templates.filter(template=>{
   const fields=[template.name,...template.tags].map(normalizeSearch);
   return terms.every(term=>fields.some(field=>field.includes(term)));
 });
 const load=async()=>{const data=await api<{templates:Template[]}>('/api/admin/content/templates');setTemplates(data.templates);setLoaded(true);};
 useEffect(()=>{void load().catch(e=>setError(message(e)));return()=>items.current.forEach(p=>URL.revokeObjectURL(p.preview));},[]);
 const patch=(id:string,value:Partial<Pending>)=>setPending(list=>list.map(p=>p.id===id?{...p,...value}:p));
 const select=(files:FileList|null)=>{if(!files)return;setError('');const list=Array.from(files);if(list.length+pending.filter(p=>p.state!=='done').length>20){setError('حداکثر ۲۰ عکس در هر نوبت انتخاب کن.');return;}const valid:Pending[]=[];for(const file of list){if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>25*1048576){setError('فقط عکس JPG، PNG یا WebP تا ۲۵ مگابایت انتخاب کن.');continue;}valid.push({id:uid(),file,preview:URL.createObjectURL(file),name:file.name.replace(/\.[^.]+$/,''),tags:'',state:'ready',progress:0});}setPending(p=>[...p,...valid]);};
 const send=async()=>{setBusy(true);setError('');try{for(const item of pending.filter(p=>p.state==='ready'||p.state==='error')){patch(item.id,{state:'uploading',error:''});try{const token=await upload(item.file,new AbortController().signal,n=>patch(item.id,{progress:Math.round(n/item.file.size*100)}));await api('/api/admin/content/templates',{method:'POST',body:{requestId:item.id,upload:token,name:item.name,tags:tagsOf(item.tags)},timeout:120000});patch(item.id,{state:'done',progress:100});}catch(e){patch(item.id,{state:'error',error:message(e)});}}await load();}catch(e){setError(message(e));}finally{setBusy(false);}};
 return <section className="cc-template-admin"><div className="cc-page-heading"><div><h1>مدیریت قالب‌ها</h1></div><button className="button" disabled={busy} onClick={()=>input.current?.click()}><ImagePlus size={18}/>افزودن عکس‌ها</button></div><input hidden ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label="انتخاب عکس‌های قالب" onChange={e=>{select(e.target.files);e.target.value='';}}/>{error&&<p className="error-text" role="alert">{error}</p>}{pending.length>0&&<section className="cc-pending-templates">{pending.map(p=><div key={p.id} className="cc-admin-template"><img src={p.preview} alt={p.name}/><div className="cc-fields"><label>نام قالب<input aria-label="نام قالب جدید" value={p.name} maxLength={120} disabled={busy||p.state==='done'} onChange={e=>patch(p.id,{name:e.target.value})}/></label><label>تگ‌ها<input aria-label="تگ‌های قالب جدید" placeholder="عطر، چوبی، نور گرم" value={p.tags} disabled={busy||p.state==='done'} onChange={e=>patch(p.id,{tags:e.target.value})}/></label><div className="cc-admin-progress" role="status">{p.state==='uploading'?<><LoaderCircle className="spin" size={16}/>{p.progress}٪</>:p.state==='done'?'ذخیره شد':p.error||'آمادهٔ ارسال'}</div>{!busy&&<button className="text-button" aria-label={'حذف انتخاب '+p.name} onClick={()=>{URL.revokeObjectURL(p.preview);setPending(list=>list.filter(i=>i.id!==p.id));}}><X size={16}/>حذف از انتخاب‌ها</button>}</div></div>)}<button className="button" disabled={busy||!pending.some(p=>p.state==='ready'||p.state==='error')} onClick={()=>void send()}>{busy?<LoaderCircle className="spin" size={17}/>:<Upload size={17}/>}ذخیرهٔ قالب‌های انتخاب‌شده</button></section>}<label className="cc-template-search"><Search size={18} aria-hidden="true"/><input type="search" aria-label="جستجوی قالب‌ها" placeholder="جستجو با نام یا تگ" value={query} onChange={event=>setQuery(event.target.value)}/></label>
 <div className="cc-admin-templates">
   {visibleTemplates.map(template=><button type="button" key={template.id} className="cc-template-card" aria-haspopup="dialog" onClick={()=>setSelected(template)}>
     <img src={rel(template.sample)} alt="" loading="lazy"/>
     <strong>{template.name}</strong>
   </button>)}
 </div>
 {loaded&&!visibleTemplates.length&&<p role="status">{query.trim()?'قالبی با این جستجو پیدا نشد.':'هنوز قالبی ثبت نشده است.'}</p>}
 {selected&&<TemplateEditor key={selected.id} template={selected} onClose={()=>setSelected(null)} onSaved={updated=>{
   setTemplates(items=>items.map(template=>template.id===updated.id?updated:template));
   setSelected(null);
 }}/>}</section>;
}
