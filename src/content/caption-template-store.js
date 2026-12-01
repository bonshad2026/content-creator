import crypto from 'node:crypto';
import {z} from 'zod';
import {templateContext} from './content-template-store.js';
const schema=z.object({name:z.string().trim().min(1).max(120),description:z.string().trim().min(1).max(500),example:z.string().trim().min(1).max(2200),prompt:z.string().trim().min(40).max(6000),active:z.boolean()}).strict();
const defaults={
 'short-intro':{description:'برای آشنایی اولیه با محصول؛ یک شروع کوتاه، معرفی روشن و جمع‌بندی ساده.',example:'کیف روزمره‌ای برای وسایل ضروری شما.\nاین مدل دو جیب داخلی و بند قابل‌تنظیم دارد؛ مشخصات کاربردی، بدون توضیح اضافه.'},
 'soft-sale':{description:'برای کمک به تصمیم خرید؛ ویژگی‌های واقعی، قیمت و روش سفارش در صورت ارائه.',example:'دنبال یک کیف جمع‌وجور برای استفادهٔ روزانه هستید؟\nدو جیب داخلی و بند قابل‌تنظیم، وسایل ضروری را در دسترس نگه می‌دارند.\nقیمت: ۸۵۰ هزار تومان. برای سفارش به وب‌سایت فروشگاه مراجعه کنید.'}
};
export function initializeCaptionTemplates(seeds){const {db,save}=templateContext();if(db.captionTemplates)return;db.captionTemplates={records:{}};for(const seed of seeds){db.captionTemplates.records[seed.id]={versions:[{...structuredClone(seed),...defaults[seed.id],active:true}]};}save();}
export function currentCaptionTemplates(){return Object.values(templateContext().db.captionTemplates.records).map(r=>r.versions.at(-1));}
export function publicCaptionTemplate(t){const {prompt,...rest}=t;return structuredClone(rest);}
export function saveCaptionTemplate(id,input){const parsed=schema.safeParse(input);if(!parsed.success)throw Object.assign(Error('نام، توضیح، نمونه و دستور قالب را کامل کن.'),{status:400});const {db,save}=templateContext();const record=id?db.captionTemplates.records[id]:null;if(id&&!record)throw Object.assign(Error('قالب کپشن پیدا نشد.'),{status:404});if(Object.keys(db.captionTemplates.records).length>=200&&!id)throw Object.assign(Error('تعداد قالب‌ها به سقف مجاز رسیده است.'),{status:409});id??='cap-'+crypto.randomBytes(10).toString('hex');const template={id,type:'caption',platforms:[],version:(record?.versions.at(-1).version||0)+1,...parsed.data};if(record)record.versions.push(template);else db.captionTemplates.records[id]={versions:[template]};save();return structuredClone(template);}
