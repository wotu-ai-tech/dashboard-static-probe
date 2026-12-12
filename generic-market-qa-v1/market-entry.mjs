import {readBudget} from './deadline.mjs';
import {translator,language} from './i18n.mjs';
import {configFromSelection,marketAdapter,unseal,wrapDashboard} from './market-binding.mjs';
import {mountCompanyWidget} from './widget.mjs';
const $=id=>document.getElementById(id);
let locale=language(navigator.language),t=translator(locale),widget=null,d=null,base=null,activeConfig=null,sequence=0,tableSequence=0,timer=null;
const status=$('status'),content=$('content'),form=$('config-form'),save=$('save'),refresh=$('refresh');
const error=()=>update({status:'unavailable'});
function localize(){
 t=translator(locale);document.documentElement.lang=locale;document.title=t('title');
 for(const el of document.querySelectorAll('[data-i18n]'))el.textContent=t(el.dataset.i18n);
 for(const el of form.querySelectorAll('select option[value=""]'))el.textContent=t('select');
}
function update(s){
 $('preview-pane').setAttribute('aria-busy',s.status==='loading'?'true':'false');
 status.textContent=s.status==='ready'?'':t(['loading','unavailable','saving','saved'].includes(s.status)?s.status:'unavailable');
 content.innerHTML=s.status==='ready'?s.html:'';
 for(const node of content.querySelectorAll('.track [data-left]')){
  const left=Number(node.dataset.left),width=node.hasAttribute('data-width')?Number(node.dataset.width):null;
  if(!Number.isFinite(left)||left<0||left>100||width!==null&&(!Number.isFinite(width)||width<0||width>100)){content.replaceChildren();status.textContent=t('unavailable');save.hidden=true;return}
  node.style.left=left+'%';if(width!==null)node.style.width=width+'%';
 }
 const locked=s.status==='saving'||s.status==='saved';for(const el of form.querySelectorAll('select,input,button'))el.disabled=locked;$('language').disabled=locked;
 save.hidden=s.canSave!==true;refresh.hidden=!widget||!['Create','Config'].includes(d?.state)||!['unavailable','ready'].includes(s.status);
}
function options(el,items,label='name'){
 const empty=new Option(t('select'),'');el.replaceChildren(empty);
 for(const item of items){if(typeof item.id!=='string'||!item.id||typeof item[label]!=='string')throw Error('Metadata shape');el.add(new Option(item[label],item.id))}
 el.value='';
}
function clearPreview(){clearTimeout(timer);timer=null;$('preview-pane').setAttribute('aria-busy','false');sequence++;widget?.dispose();widget=null;activeConfig=null;content.replaceChildren();status.textContent='';save.hidden=true;refresh.hidden=true}
async function mount(c){
 clearPreview();const id=sequence;
 try{const adapter=await readBudget()(()=>marketAdapter(c,locale));if(id!==sequence)return;activeConfig=c;widget=mountCompanyWidget(wrapDashboard(d,adapter),adapter,{update});await widget.initial}catch{if(id===sequence)error()}
}
async function selectTable(){
 clearPreview();const id=++tableSequence;
 options($('view'),[]);options($('period'),[]);options($('tag'),[]);
 if(!$('table').value)return;
 try{
  const read=readBudget(),table=await read(()=>base.getTableById($('table').value));
  const [views,fields]=await read(()=>Promise.all([table.getViewMetaList(),table.getFieldMetaList()]));
  if(id!==tableSequence)return;
  options($('view'),views);options($('period'),fields);options($('tag'),fields)
 }catch{if(id===tableSequence)error()}
}
async function start(){
 localize();$('language').value=locale;
 if(parent===window){error();return}
 try{
  const {bitable}=await readBudget()(()=>import('./sdk/index.mjs'));d=bitable.dashboard;base=bitable.base;const configMode=['Create','Config'].includes(d.state);$('config-pane').hidden=!configMode;$('shell').classList.toggle('is-config',configMode);document.querySelector('.language-row').hidden=!configMode;
  if(d.state==='Create'){
   form.hidden=false;status.textContent=t('configure');
   options($('table'),await readBudget()(()=>base.getTableMetaList()));await selectTable();
   $('table').addEventListener('change',()=>void selectTable());
   async function previewSelection(){
    clearTimeout(timer);timer=null;if(!form.checkValidity())return;
    try{const view=$('view');const cfg=configFromSelection({tableId:$('table').value,viewId:view.value,viewName:view.selectedOptions[0]?.text??'',periodField:$('period').value,tagField:$('tag').value,subject:$('subject').value.trim(),section:$('section').value});await mount(cfg)}catch{error()}
   }
   function changed(){clearPreview();if(form.checkValidity())timer=setTimeout(()=>void previewSelection(),180)}
   for(const id of ['view','period','tag','subject','section'])$(id).addEventListener('input',changed);
   form.addEventListener('submit',e=>{e.preventDefault();void previewSelection()});
  }else if(['View','FullScreen','Config'].includes(d.state)){
   const {config}=await readBudget()(async()=>unseal(await d.getConfig()));
   $('locked').hidden=d.state!=='Config';await mount(config)
  }else{error();return}
  $('language').addEventListener('change',async()=>{locale=language($('language').value);localize();try{if(activeConfig)await mount(activeConfig);else if(d.state==='Create')status.textContent=t('configure')}catch{error()}});
  save.addEventListener('click',()=>void widget?.save());
  refresh.addEventListener('click',()=>void widget?.refresh());
  window.addEventListener('pagehide',()=>{clearTimeout(timer);sequence++;widget?.dispose()},{once:true});
 }catch{error()}
}
start();
