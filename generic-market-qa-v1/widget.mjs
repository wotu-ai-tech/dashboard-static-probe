// Generic widget lifecycle. Caller supplies a digest-verified configuration.
// It never reads records, changes sharing, requests credentials or saves automatically.
import {bindDashboard,renderGoals,renderKpis} from './display.mjs';
const fail=()=>{throw new Error('Widget source or state unavailable')};
export function mountCompanyWidget(dashboard,adapter,ui){
 if(!dashboard||!adapter||!ui||!['goals','kpis'].includes(adapter.section))fail();
 let closed=false,binding=null,preview=null,saving=false,generation=0;
 const render=adapter.section==='goals'?renderGoals:renderKpis;
 const view=state=>{
  if(closed)return;
  ui.update(state);
  if(state.status==='ready'&&['View','FullScreen'].includes(dashboard.state)){
   // setRendered is a host lifecycle notification, not evidence of business acceptance.
   try{Promise.resolve(dashboard.setRendered()).catch(()=>{});}catch{}
  }
 };
 const unavailable=()=>view({status:'unavailable',html:'',canSave:false});
 const configured=async state=>{
  if(dashboard.state!==state)return false;
  let old;
  try{old=await dashboard.getConfig();}
  catch{
   // The real host rejects getConfig in Create before a new widget has a saved config.
   // Only that same new-widget state may use the verified preview mapping.
   return state==='Create'&&dashboard.state===state;
  }
  return dashboard.state===state&&(state==='Create'
   ? old==null||(Array.isArray(old.dataConditions)&&old.dataConditions.length===0&&(!old.customConfig||Object.keys(old.customConfig).length===0))
   : state==='Config'&&adapter.validateConfig(old)===true);
 };
 const refresh=async()=>{
  const id=++generation,state=dashboard.state;preview=null;view({status:'loading',html:'',canSave:false});
  try{
   if(!['Config','Create'].includes(state)||!await configured(state))fail();
   const c=structuredClone(adapter.config);
   const raw=await dashboard.getPreviewData(c.dataConditions[0]);
   if(closed||id!==generation)return;
   if(!await configured(state))fail();
   const html=render(adapter.decode(raw,c),adapter.subject,adapter.locale);
   if(closed||id!==generation)return;
   preview={id,config:c,state};
   view({status:'ready',html,canSave:true});
  }catch{if(!closed&&id===generation)unavailable();}
 };
 const save=async()=>{
  if(closed||saving||!preview||preview.id!==generation||dashboard.state!==preview.state)return false;
  saving=true;
  const id=generation,state=preview.state,config=structuredClone(preview.config);
  preview=null;
  view({status:'saving',html:'',canSave:false});
  try{
   if(!await configured(state)||closed||id!==generation)fail();
   if(await dashboard.saveConfig(config)!==true)fail();
   if(!closed&&id===generation)view({status:'saved',html:'',canSave:false});
   return true;
  }catch{if(!closed&&id===generation)unavailable();return false;}
  finally{saving=false;}
 };
 let initial;
 if(['View','FullScreen'].includes(dashboard.state)){
  binding=bindDashboard(dashboard,{...adapter,update:view,canRead:()=>['View','FullScreen'].includes(dashboard.state)});
  initial=binding.initial;
 }else if(['Create','Config'].includes(dashboard.state)){
  // Never overwrite an unrelated existing component. Create mode must be empty.
  initial=refresh();
 }else{unavailable();initial=Promise.resolve();}
 return {initial,refresh:()=>closed?Promise.resolve():binding?binding.refresh():saving?Promise.resolve():refresh(),save,dispose(){closed=true;generation++;preview=null;binding?.dispose();}};
}
