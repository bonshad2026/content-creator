import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {TemplateAdminPage} from './TemplateAdminPage';
const mock=vi.hoisted(()=>({api:vi.fn(),upload:vi.fn()}));
vi.mock('./api',async original=>({...await original<typeof import('./api')>(),api:mock.api}));
vi.mock('./upload',()=>({upload:mock.upload}));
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
