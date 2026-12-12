import {readBudget} from './deadline.mjs';
import {makeAdapter} from './adapter.mjs';
import {mountCompanyWidget} from './widget.mjs';
const status=document.getElementById('status'),content=document.getElementById('content'),save=document.getElementById('save'),refresh=document.getElementById('refresh'),form=document.getElementById('config-form'),input=document.getElementById('config-input');
let widget=null,mode='',busy=false;
function update(s){
 status.textContent=({loading:'正在加载…',ready:'',unavailable:'暂时无法读取此组件的数据',saving:'正在保存…',saved:'配置已保存'})[s.status]??'暂时无法读取此组件的数据';
 content.innerHTML=s.status==='ready'?s.html:'';
 for(const node of content.querySelectorAll('.track [data-left]')){
  const left=Number(node.dataset.left);
  const width=node.hasAttribute('data-width')?Number(node.dataset.width):null;
  if(!Number.isFinite(left)||left<0||left>100||width!==null&&(!Number.isFinite(width)||width<0||width>100)){
   content.replaceChildren();status.textContent='暂时无法读取此组件的数据';save.hidden=true;return;
  }
  node.style.left=left+'%';
  if(width!==null)node.style.width=width+'%';
 }
 save.hidden=s.canSave!==true;
 refresh.hidden=!widget||!['Create','Config'].includes(mode)||!['unavailable','ready'].includes(s.status);
}
const unavailable=()=>update({status:'unavailable',html:'',canSave:false});
async function start(){
 if(parent===window){unavailable();return}
 const pin=document.querySelector('meta[name=config-pin]')?.content;
 if(!/^[0-9a-f]{64}$/.test(pin??'')){unavailable();return}
 try{
  const {bitable}=await readBudget()(()=>import('../sdk/index.mjs')),d=bitable.dashboard;mode=d.state;
  async function mount(c){
   const adapter=await readBudget()(()=>makeAdapter(c,pin));
   if(d.state!==mode)throw Error('STATE_CHANGED');
   widget?.dispose();widget=mountCompanyWidget(d,adapter,{update});await widget.initial;
  }
  save.addEventListener('click',()=>void widget?.save());
  refresh.addEventListener('click',()=>void widget?.refresh());
  window.addEventListener('pagehide',()=>widget?.dispose(),{once:true});
  if(mode==='Create'){
   form.hidden=false;status.textContent='请填写已核验的组件配置';
   form.addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;busy=true;
    try{const c=JSON.parse(input.value);await mount(c);input.value='';form.hidden=true}
    catch{unavailable()}finally{busy=false}
   });
  }else if(['View','FullScreen','Config'].includes(mode)){await mount(await readBudget()(()=>d.getConfig()))}
  else unavailable();
 }catch{unavailable()}
}
start();
