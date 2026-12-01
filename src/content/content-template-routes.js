import {currentCaptionTemplates,saveCaptionTemplate} from './caption-template-store.js';
import {initContentTemplates} from './content-catalog.js';
import {currentTemplates,publicTemplate,createTemplate,updateTemplate,exclusiveTemplateWork,thumbnailPath,TEMPLATE_LIMITS} from './content-template-store.js';
const fail=(status,message)=>Object.assign(Error(message),{status});
export async function registerContentTemplateRoutes(app,{db,save,requireUser,requireAdmin,wrap}){
  if(!requireUser||!requireAdmin||!wrap)throw Error('Template routes require user and admin authorization');
  await initContentTemplates({db,save});
  app.get('/api/content/templates/:id/versions/:version/thumbnail',wrap(async(req,res)=>{
    const file=thumbnailPath(req.params.id,req.params.version);
    res.set('Cache-Control','public, max-age=31536000, immutable');res.type('webp').sendFile(file);
  }));
  app.get('/api/admin/content/caption-templates',requireUser,requireAdmin,(_req,res)=>res.json({templates:currentCaptionTemplates()}));
  app.post('/api/admin/content/caption-templates',requireUser,requireAdmin,wrap(async(req,res)=>{const template=await exclusiveTemplateWork(()=>saveCaptionTemplate(null,req.body));res.status(201).json({template});}));
  app.put('/api/admin/content/caption-templates/:id',requireUser,requireAdmin,wrap(async(req,res)=>{const template=await exclusiveTemplateWork(()=>saveCaptionTemplate(req.params.id,req.body));res.json({template});}));
  app.get('/api/admin/content/templates',requireUser,requireAdmin,(_req,res)=>res.json({templates:currentTemplates().map(publicTemplate),limits:TEMPLATE_LIMITS}));
  app.post('/api/admin/content/templates',requireUser,requireAdmin,wrap(async(req,res)=>{
    if(Object.prototype.hasOwnProperty.call(req.body||{},'items')){
      if(Object.keys(req.body).length!==1||!Array.isArray(req.body.items)||!req.body.items.length||req.body.items.length>TEMPLATE_LIMITS.batch)throw fail(400,'حداکثر ۲۰ عکس در هر نوبت بفرست.');
      const results=[];
      for(const [index,item] of req.body.items.entries()){
        try{const template=await exclusiveTemplateWork(()=>createTemplate(item,req.user));results.push({index,ok:true,template});}
        catch(error){results.push({index,ok:false,status:error.status||500,error:error.status&&error.status<500?error.message:'ذخیرهٔ قالب انجام نشد؛ دوباره تلاش کن.'});}
      }
      return res.status(200).json({results});
    }
    const template=await exclusiveTemplateWork(()=>createTemplate(req.body,req.user));res.status(201).json({template});
  }));
  app.put('/api/admin/content/templates/:id',requireUser,requireAdmin,wrap(async(req,res)=>{
    const template=await exclusiveTemplateWork(()=>updateTemplate(req.params.id,req.body));res.json({template});
  }));
}
