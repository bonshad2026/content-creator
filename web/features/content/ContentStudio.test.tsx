import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {expect,it,vi,afterEach} from 'vitest';
import {Wizard,ContentStudio,searchTemplates} from './ContentStudio';
const mock=vi.hoisted(()=>({api:vi.fn()}));
vi.mock('../../api',async original=>({...await original<typeof import('../../api')>(),api:mock.api}));
const catalog={platforms:[{id:'instagram',name:'اینستاگرام',enabled:true},{id:'telegram',name:'تلگرام',enabled:false}],categories:[{id:'beauty',name:'آرایشی‌بهداشتی',subcategories:[{id:'skincare',name:'مراقبت پوست'}]},{id:'jewelry',name:'زیورآلات',subcategories:[{id:'bracelets',name:'دستبند'}]}],goals:[{id:'introduce',name:'معرفی محصول'}],imageTemplates:[{id:'blue-splash',name:'اسپلش آبی',sample:'/sample.webp',category:'beauty',subcategories:['skincare'],platforms:['instagram'],tags:['آب','skincare'],goals:['introduce'],inputs:{maxProducts:1},formats:[{id:'portrait',label:'پست عمودی · ۴:۵'}]},{id:'wrist',name:'روی مچ',sample:'/wrist.webp',category:'jewelry',subcategories:['bracelets'],platforms:['instagram'],tags:['طلایی','دستبند','bracelet'],goals:['introduce'],inputs:{maxProducts:3},formats:[{id:'portrait',label:'پست عمودی · ۴:۵'}]}],captionTemplates:[{id:'short-intro',name:'معرفی کوتاه'}]};
afterEach(()=>{cleanup();vi.clearAllMocks();location.hash='';});
it.each(['continue','discard'])('offers to %s an existing draft before choosing a template',async choice=>{
 location.hash='#/create';
 const draft={id:'existing',name:'پیش‌نویس قبلی',completed:false};
 mock.api.mockImplementation(async(path:string)=>path==='/api/content/catalog'?catalog:path==='/api/content'?[draft]:{ok:true});
 render(<ContentStudio user={{name:'تست',phone:'09120000000'}} onLogout={vi.fn()}/>);
 await screen.findByRole('dialog',{name:'پیش‌نویس داری'});
 expect(screen.queryByRole('searchbox')).toBeNull();
 if(choice==='continue'){
  fireEvent.click(screen.getByRole('button',{name:'ادامهٔ پیش‌نویس'}));
  expect(location.hash).toBe('#/content/existing');
  expect(mock.api.mock.calls.some(([path])=>path.endsWith('/discard'))).toBe(false);
 }else{
  fireEvent.click(screen.getByRole('button',{name:'حذف پیش‌نویس و ساخت جدید'}));
  await screen.findByRole('searchbox');
  expect(mock.api).toHaveBeenCalledWith('/api/content/existing/discard',{method:'POST',body:{confirm:true}});
 }
});
it('selects a template directly without platform or goal steps',async()=>{
 const create=vi.fn().mockResolvedValue(undefined);render(<Wizard catalog={catalog} onCreate={create}/>);
 expect(screen.queryByRole('button',{name:'اینستاگرام'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/اسپلش آبی/}));
 expect(create).not.toHaveBeenCalled();expect((screen.getByRole('button',{name:'ادامه و افزودن عکس'}) as HTMLButtonElement).disabled).toBe(true);fireEvent.click(screen.getByRole('radio',{name:/معرفی کوتاه/}));fireEvent.click(screen.getByRole('button',{name:'ادامه و افزودن عکس'}));
 await waitFor(()=>expect(create).toHaveBeenCalledWith({imageTemplate:'blue-splash',captionTemplate:'short-intro'}));
});
it('searches names and tags with Persian/Arabic spelling normalization',()=>{
 expect(searchTemplates(catalog,'طلايی').map(t=>t.id)).toEqual(['wrist']);expect(searchTemplates(catalog,'دست‌بند').map(t=>t.id)).toEqual(['wrist']);expect(searchTemplates(catalog,'BRACELET').map(t=>t.id)).toEqual(['wrist']);
 render(<Wizard catalog={catalog} onCreate={vi.fn()}/>);fireEvent.change(screen.getByRole('searchbox',{name:'جست‌وجوی قالب'}),{target:{value:'طلایی'}});expect(screen.queryByRole('button',{name:/اسپلش آبی/})).toBeNull();expect(screen.getByRole('button',{name:/روی مچ/})).toBeTruthy();
});
it('shows an explicit next action after an uploaded photo',async()=>{
 location.hash='#/content/test-draft';const edit={id:'test-draft',templateId:'blue-splash',name:'اسپلش آبی',status:'awaiting',stage:null,createdAt:Date.now(),completed:false,locked:false,brief:'',fields:{},fieldDefinitions:[],hasPhoto:true,photo:'/api/content/test-draft/photo?v=p',question:null,result:null};
 mock.api.mockImplementation(async(path:string)=>path==='/api/content/catalog'?catalog:path==='/api/content'?[]:edit);render(<ContentStudio user={{name:'تست',phone:'09120000000'}} onLogout={vi.fn()}/>);
 expect(await screen.findByRole('img',{name:'قالب انتخاب‌شده: اسپلش آبی'})).toBeTruthy();expect(screen.getByRole('button',{name:'تغییر عکس محصول'})).toBeTruthy();expect(screen.queryByRole('button',{name:'پیوست'})).toBeNull();expect(screen.getByRole('button',{name:'توضیح صوتی'})).toBeTruthy();
 expect(await screen.findByText('عکس رسید؛ توضیح اختیاری است. «تولید محتوا» را بزن.')).toBeTruthy();expect((screen.getByRole('button',{name:'تولید محتوا'}) as HTMLButtonElement).disabled).toBe(false);
});

it('chooses caption structure independently for any image template',async()=>{const create=vi.fn().mockResolvedValue(undefined);render(<Wizard catalog={{...catalog,captionTemplates:[...catalog.captionTemplates,{id:'soft-sale',name:'فروش ساده'}]}} onCreate={create}/>);fireEvent.click(screen.getByRole('radio',{name:/فروش ساده/}));fireEvent.click(screen.getByRole('button',{name:/روی مچ/}));fireEvent.click(screen.getByRole('button',{name:'ادامه و افزودن عکس'}));await waitFor(()=>expect(create).toHaveBeenCalledWith({imageTemplate:'wrist',captionTemplate:'soft-sale'}));});

it('requires explicit image and caption selection and scrolls to captions',()=>{const scroll=vi.fn();const old=HTMLElement.prototype.scrollIntoView;HTMLElement.prototype.scrollIntoView=scroll;try{render(<Wizard catalog={catalog} onCreate={vi.fn()}/>);const next=screen.getByRole('button',{name:'ادامه و افزودن عکس'}) as HTMLButtonElement;expect(next.disabled).toBe(true);expect((screen.getByRole('radio',{name:/معرفی کوتاه/}) as HTMLInputElement).checked).toBe(false);fireEvent.click(screen.getByRole('radio',{name:/معرفی کوتاه/}));expect(next.disabled).toBe(true);fireEvent.click(screen.getByRole('button',{name:/اسپلش آبی/}));expect(scroll).toHaveBeenCalledWith({behavior:'smooth',block:'start'});expect(next.disabled).toBe(false);}finally{HTMLElement.prototype.scrollIntoView=old;}});

it('shows an accepted revision while its image is still processing',async()=>{location.hash='#/content/pending-test';const content={id:'pending-test',templateId:'blue-splash',name:'اسپلش آبی',status:'rendering',stage:'receiving_image',locked:true,completed:false,brief:'',fields:{},fieldDefinitions:[],hasPhoto:false,photo:null,question:null,versions:[],result:null,pendingRevision:{id:'next-version',text:'نور را گرم‌تر کن'}};mock.api.mockImplementation(async(path:string)=>path==='/api/content/catalog'?catalog:path==='/api/content/logos'?[]:path==='/api/content'?[]:content);render(<ContentStudio user={{name:'تست',phone:'09120000000'}} onLogout={vi.fn()}/>);expect(await screen.findByText('نور را گرم‌تر کن')).toBeTruthy();expect(screen.getByText('در حال دریافت تصویر')).toBeTruthy();});
