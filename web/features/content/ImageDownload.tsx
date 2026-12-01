import {useEffect,useRef,useState} from 'react';
import {AlertCircle,Download,LoaderCircle,X} from 'lucide-react';
import {Modal} from '../../components/Modal';
import {getToken,rel} from '../../api';
export function ImageDownload({image}:{image:string}){
 const [open,setOpen]=useState(false),[format,setFormat]=useState('png'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const controller=useRef<AbortController|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;controller.current?.abort();};},[]);
 useEffect(()=>{if(!error)return;const timer=setTimeout(()=>setError(''),7000);return()=>clearTimeout(timer);},[error]);
 async function download(){if(controller.current)return;setBusy(true);setError('');const ctl=new AbortController();controller.current=ctl;const timer=setTimeout(()=>ctl.abort(),120000);try{
  const response=await fetch(rel(image+'&download=1&format='+format),{credentials:'same-origin',headers:getToken()?{'X-Creator-Token':getToken()}:{},signal:ctl.signal});
  if(!response.ok){let text='آماده‌سازی تصویر انجام نشد؛ دوباره تلاش کن.';try{const body=await response.json();if(typeof body.error==='string'&&body.error.length<240)text=body.error;}catch{}throw Error(text);}
  if(!response.headers.get('content-type')?.startsWith('image/'))throw Error('فایل تصویر دریافت نشد؛ دوباره تلاش کن.');
  const blob=await response.blob();if(!blob.size)throw Error('فایل تصویر خالی است؛ دوباره تلاش کن.');if(!alive.current)return;
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='content.'+format;document.body.appendChild(link);try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}setOpen(false);
 }catch(e){if(alive.current)setError(ctl.signal.aborted?'دریافت تصویر بیش از حد طول کشید؛ دوباره تلاش کن.':e instanceof TypeError?'ارتباط قطع شد؛ اتصال اینترنت را بررسی کن و دوباره تلاش کن.':e instanceof Error?e.message:'دانلود انجام نشد؛ دوباره تلاش کن.');}finally{clearTimeout(timer);controller.current=null;if(alive.current)setBusy(false);}}
 return <><button className="button" onClick={()=>setOpen(true)}><Download size={17}/>دانلود تصویر</button>{open&&<Modal title="دانلود تصویر" busy={busy} onClose={()=>setOpen(false)}><p className="cc-helper">فرمت مناسب استفاده‌ات را انتخاب کن.</p><div className="cc-download-formats">{[{id:'png',name:'PNG',hint:'کیفیت اصلی و پشتیبانی از شفافیت'},{id:'webp',name:'WebP',hint:'مناسب وب، با حفظ شفافیت'},{id:'jpeg',name:'JPEG',hint:'سازگار با بیشتر برنامه‌ها؛ بدون شفافیت'}].map(f=><label key={f.id} className={format===f.id?'is-selected':''}><input type="radio" name="download-format" disabled={busy} checked={format===f.id} onChange={()=>setFormat(f.id)}/><span><b>{f.name}</b><small>{f.hint}</small></span></label>)}</div><button className="button cc-download-confirm" disabled={busy} aria-busy={busy} onClick={()=>void download()}>{busy?<><LoaderCircle className="spin" size={17}/><span role="status">در حال آماده‌سازی فایل…</span></>:<><Download size={17}/>دانلود {format.toUpperCase()}</>}</button></Modal>}{error&&<div className="cc-toast-error" role="alert"><AlertCircle size={21}/><div><b>دانلود انجام نشد</b><p>{error}</p></div><button aria-label="بستن پیام خطا" onClick={()=>setError('')}><X size={17}/></button></div>}</>;
}
