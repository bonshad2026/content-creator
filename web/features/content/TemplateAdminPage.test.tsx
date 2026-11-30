import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {TemplateAdminPage} from './TemplateAdminPage';
const mock=vi.hoisted(()=>({api:vi.fn(),upload:vi.fn()}));
vi.mock('../../api',async original=>({...await original<typeof import('../../api')>(),api:mock.api}));
vi.mock('../../upload',()=>({upload:mock.upload}));

it('filters by name and tag and only edits the selected template', async () => {
 const bracelet = {id:'bracelet',version:1,name:'دستبند',tags:['طلايی'],active:true,sample:'/bracelet.webp'};
 const perfume = {id:'perfume',version:1,name:'عطر',tags:['چوبی'],active:false,sample:'/perfume.webp'};
 mock.api.mockImplementation(async (_path, options) => options?.method === 'PUT'
   ? {template:{...perfume,...options.body,version:2}}
   : {templates:[bracelet,perfume]});
 render(<TemplateAdminPage/>);

 await screen.findByRole('button',{name:'دستبند'});
 expect(screen.queryByLabelText('نام قالب')).toBeNull();
 const search = screen.getByRole('searchbox',{name:'جستجوی قالب‌ها'});
 fireEvent.change(search,{target:{value:'طلایی'}});
 expect(screen.getByRole('button',{name:'دستبند'})).toBeTruthy();
 expect(screen.queryByRole('button',{name:'عطر'})).toBeNull();
 fireEvent.change(search,{target:{value:'عطر'}});
 expect(screen.queryByRole('button',{name:'دستبند'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'عطر'}));
 expect(screen.getByRole('dialog',{name:'عطر'})).toBeTruthy();
 fireEvent.change(screen.getByLabelText('نام قالب'),{target:{value:'عطر تازه'}});
 fireEvent.click(screen.getByRole('button',{name:'ذخیره'}));
 await screen.findByRole('button',{name:'عطر تازه'});
 expect(screen.queryByRole('dialog')).toBeNull();
 expect(mock.api).toHaveBeenCalledWith('/api/admin/content/templates/perfume',{
   method:'PUT',body:{name:'عطر تازه',tags:['چوبی'],active:false},
 });
});

it('uploads several templates independently and retries only failures with the same request ID',async()=>{
 let fail=true;
 mock.upload.mockImplementation(async(f:File)=>f.name);
 mock.api.mockImplementation(async(_path:string,options?:{method:string;body:any})=>{
  if(options?.method==='POST'&&options.body.name==='دومی'&&fail)throw Error('ارسال انجام نشد');
  return {templates:[]};
 });
 render(<TemplateAdminPage/>);
 fireEvent.change(screen.getByLabelText('انتخاب عکس‌های قالب'),{target:{files:[new File(['a'],'اولی.png',{type:'image/png'}),new File(['b'],'دومی.png',{type:'image/png'})]}});
 fireEvent.change(screen.getAllByLabelText('تگ‌های قالب جدید')[0],{target:{value:'آب، نور گرم'}});
 fireEvent.click(screen.getByRole('button',{name:'ذخیرهٔ قالب‌های انتخاب‌شده'}));
 await screen.findByText('ارسال انجام نشد');
 await waitFor(()=>expect((screen.getByRole('button',{name:'ذخیرهٔ قالب‌های انتخاب‌شده'}) as HTMLButtonElement).disabled).toBe(false));
 const posts=()=>mock.api.mock.calls.filter(([,opts])=>opts?.method==='POST').map(([,opts])=>opts.body);
 expect(posts()).toHaveLength(2);expect(posts()[0].tags).toEqual(['آب','نور گرم']);
 const retryId=posts()[1].requestId;fail=false;
 fireEvent.click(screen.getByRole('button',{name:'ذخیرهٔ قالب‌های انتخاب‌شده'}));
 await waitFor(()=>expect(screen.getAllByText('ذخیره شد')).toHaveLength(2));
 expect(posts()).toHaveLength(3);expect(posts()[2].requestId).toBe(retryId);expect(posts()[2].name).toBe('دومی');
});
