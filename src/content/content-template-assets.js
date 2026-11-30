import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {DATA_DIR} from '../platform/state.ts';
import {preparePhoto} from '../rendering/photo/photo-motion.js';
import {ffmpegPath} from '../media/ffmpeg-path.js';

export const TEMPLATE_DIR=path.join(DATA_DIR,'content-templates');
export const MAX_TEMPLATE_BYTES=512*1024*1024;
export const assetHash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const fail=message=>Object.assign(Error(message),{status:400});
export function validatedAsset(asset){
  if(!asset||!/^assets\/[a-f0-9]{64}\.(bin|png|webp)$/.test(asset.file)||!/^([a-f0-9]{64})$/.test(asset.sha256)||path.basename(asset.file).split('.')[0]!==asset.sha256)throw fail('مرجع قالب معتبر نیست.');
  const file=path.resolve(TEMPLATE_DIR,asset.file),real=fs.realpathSync(file),base=fs.realpathSync(TEMPLATE_DIR)+path.sep;
  if(!real.startsWith(base)||fs.lstatSync(file).isSymbolicLink()||!fs.statSync(file).isFile()||assetHash(file)!==asset.sha256)throw fail('مرجع قالب معتبر نیست.');
  return file;
}
function thumbnail(input,output){return new Promise((resolve,reject)=>{
  const proc=spawn(ffmpegPath,['-hide_banner','-loglevel','error','-y','-threads','2','-i',input,'-vf','scale=480:480:force_original_aspect_ratio=decrease,setsar=1','-frames:v','1','-c:v','libwebp','-quality','78',output],{windowsHide:true});
  const timer=setTimeout(()=>{proc.kill();reject(fail('پردازش عکس بیش از حد طول کشید.'));},30000);proc.stderr.resume();proc.on('error',error=>{clearTimeout(timer);reject(error);});proc.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(fail('عکس قالب خوانده نشد.'));});
});}
// Keep the uploaded bytes, a full normalized transport image, and a separate small gallery asset.
export async function storeTemplateAssets(input){
  const dir=path.join(TEMPLATE_DIR,'assets');fs.mkdirSync(dir,{recursive:true});
  const temp=fs.mkdtempSync(path.join(TEMPLATE_DIR,'prepare-'));
  try{
    const original=path.join(temp,'original.bin');fs.copyFileSync(input,original);
    const reference=path.join(temp,'reference.png'),sample=path.join(temp,'thumbnail.webp');
    await preparePhoto(original,reference);await thumbnail(reference,sample);
    const pending=[[original,'bin'],[reference,'png'],[sample,'webp']].map(([file,ext])=>({source:file,file:`assets/${assetHash(file)}.${ext}`,sha256:assetHash(file),bytes:fs.statSync(file).size}));
    const used=fs.readdirSync(dir).reduce((n,name)=>n+fs.statSync(path.join(dir,name)).size,0);
    const extra=pending.filter(a=>!fs.existsSync(path.join(TEMPLATE_DIR,a.file))).reduce((n,a)=>n+a.bytes,0);
    if(used+extra>MAX_TEMPLATE_BYTES)throw Object.assign(Error('فضای قالب‌ها پر شده است.'),{status:409});
    for(const a of pending){const target=path.join(TEMPLATE_DIR,a.file);try{fs.copyFileSync(a.source,target,fs.constants.COPYFILE_EXCL);}catch(error){if(error.code!=='EEXIST')throw error;}validatedAsset(a);}
    const [sourceAsset,referenceAsset,thumbnailAsset]=pending.map(({source,...a})=>a);
    return {original:sourceAsset,reference:referenceAsset,thumbnail:thumbnailAsset};
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
