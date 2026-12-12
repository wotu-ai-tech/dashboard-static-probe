import {readBudget} from './deadline.mjs';
import {translator} from './i18n.mjs';
export const PERIODS = ['昨日','本周','本月','本财季','本财年'];
export const GOALS = PERIODS.slice(2);
const nf = new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const finite = x => x === null || (typeof x === 'number' && Number.isFinite(x));
const esc = x => String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function numberText(x) {
  if (!finite(x)) throw new Error('Invalid display value');
  if (x === null) return '—';
  if (x !== 0 && Math.abs(x) < 0.005) return x > 0 ? '<0.01' : '>-0.01';
  return nf.format(Object.is(x,-0)?0:x);
}
export function percentText(x,t=translator()) {
  return x === null ? t('noCompare') : (x > 0 ? '+' : '') + numberText(x) + '%';
}
function ordered(rows, periods, subject, fields) {
  if (!Array.isArray(rows) || rows.length !== periods.length) throw new Error('Incomplete display scope');
  const map = new Map();
  for (const r of rows) {
    if (!r || r.subject !== subject || !periods.includes(r.period) || map.has(r.period) || fields.some(k=>!Object.hasOwn(r,k)||!finite(r[k]))) throw new Error('Invalid display scope or value');
    map.set(r.period,r);
  }
  return periods.map(p=>map.get(p));
}
function assertSubject(snapshot, subject) {
  if (!snapshot || typeof subject !== 'string' || !subject || snapshot.subject !== subject) throw new Error('Unverified subject');
}
function validateKpis(snapshot,subject) {
  assertSubject(snapshot,subject);
  const kpis=ordered(snapshot.kpis,PERIODS,subject,['actualWan','yoyPercent','momPercent']);
  for (const r of kpis) if(r.actualWan===null && (r.yoyPercent!==null||r.momPercent!==null)) throw new Error('Comparison without actual');
  if(kpis.some(r=>['feePercent','feeMomPoints','feeYoyPoints'].some(k=>Object.hasOwn(r,k)))) throw new Error('Unexpected display fields');
  return kpis;
}
function validateGoals(snapshot,subject) {
  assertSubject(snapshot,subject);
  const goals=ordered(snapshot.goals,GOALS,subject,['actualWan','targetWan','completionPercent','gapWan']);
  for (const r of goals) {
    if(r.targetWan!==null && r.targetWan<=0) throw new Error('Nonpositive qualified target');
    if((r.targetWan===null||r.actualWan===null)&&(r.completionPercent!==null||r.gapWan!==null)) throw new Error('Unqualified goal result');
    // Both values are upstream results; no local substitute or ratio calculation.
    if((r.completionPercent===null)!==(r.gapWan===null)) throw new Error('Incomplete goal result');
    if(r.gapWan!==null && Math.sign(r.gapWan)!==Math.sign(r.targetWan-r.actualWan)) throw new Error('Gap direction inconsistent with source');
    // Only the verified source adapter may declare independently qualified goal actual.
    // Unspecified scope keeps the original same-source consistency guard.
    const scope=r.actualScope===undefined?'same_as_kpi':r.actualScope;
    if(!['same_as_kpi','target_qualified'].includes(scope)) throw new Error('Unverified goal actual scope');
  }
  return goals;
}
const val=(x,t=translator())=>'<span title="'+esc(x===null?t('noData'):String(x))+'">'+esc(numberText(x))+'</span>';
function comparison(label,x,t) {
  const cls=x===null?'muted':x>0?'up':x<0?'down':'neutral';
  return '<div class="comparison"><span>'+label+'</span><span class="'+cls+'">'+esc(percentText(x,t))+'</span></div>';
}
function kpiSection(kpis,t) {
  // Show a shared empty comparison state only when every comparison is absent.
  // A valid zero is still a comparison; partially available data stays per period.
  const hasComparisons=kpis.some(r=>r.yoyPercent!==null||r.momPercent!==null);
  const cards=kpis.map(r=>'<article class="card"><h3>'+esc(t(r.period))+'</h3><div class="amount">'+val(r.actualWan,t)+'</div>'+(hasComparisons?comparison(t('yoy'),r.yoyPercent,t)+comparison(t('mom'),r.momPercent,t):'')+'</article>').join('');
  const note=hasComparisons?'':'<p class="caption comparison-note">'+esc(t('noComparisons'))+'</p>';
  return '<section aria-label="'+esc(t('netLabel'))+'"><header><h2>'+esc(t('net'))+'</h2><span>'+esc(t('money'))+'</span></header><div class="kpis">'+cards+'</div>'+note+'</section>';
}
function goalSection(goals,t) {
  // Display scale only; use the same zero and 100% references on all cards.
  const rates=goals.filter(r=>r.completionPercent!==null).map(r=>r.completionPercent);
  const lo=Math.min(0,...rates),hi=Math.max(100,...rates);
  const unit=Math.max(Math.abs(lo),Math.abs(hi));
  const pos=x=>100*((x/unit)-(lo/unit))/((hi/unit)-(lo/unit));
  const target=goals.map(r=>{
    const valid=r.completionPercent!==null;
    const absolute=r.gapWan===null?null:Math.abs(r.gapWan);
    const gapAmount=absolute===null?'':absolute<0.005?numberText(absolute*10000)+t('yuan'):numberText(absolute)+t('wan');
    const gap=r.gapWan===null?'—':r.gapWan>0?t('short')+gapAmount:r.gapWan<0?t('excess')+gapAmount:t('met');
    const bar=valid?'<div class="bullet" role="img" aria-label="'+esc(t('rate'))+' '+esc(numberText(r.completionPercent))+'%；'+esc(t('reference'))+'"><div class="track"><i class="actual-fill" data-left="'+Math.min(pos(0),pos(r.completionPercent))+'" data-width="'+Math.abs(pos(r.completionPercent)-pos(0))+'"></i><b class="zero-mark" data-left="'+pos(0)+'"></b><b class="target-mark" data-left="'+pos(100)+'"></b></div></div>':'<div class="unavailable">'+(r.targetWan===null?t('noTarget'):r.actualWan===null?t('noActual'):t('uncomputable'))+'</div>';
    const qualifier=r.actualScope==='target_qualified'?t('qualified'):t('actualNet');
    return '<article class="card goal"><div class="goal-head"><h3>'+esc(t(r.period))+'</h3><div class="goal-rate"><span>'+esc(t('rate'))+'</span><strong>'+esc(valid?numberText(r.completionPercent)+'%':'—')+'</strong></div></div><div class="goal-amounts"><div title="'+esc(qualifier)+'"><span>'+esc(t('actual'))+'</span>'+val(r.actualWan,t)+'</div><div><span>'+esc(t('target'))+'</span>'+val(r.targetWan,t)+'</div></div><div class="goal-progress">'+bar+'<div class="goal-gap">'+esc(r.gapWan===null?t('gap'):gap)+'</div></div></article>';

  }).join('');
  const notes=[goals.some(r=>r.actualScope==='target_qualified')?t('qualifiedNote'):'',rates.length?t('lineNote'):''].filter(Boolean);
  return '<section aria-label="'+esc(t('goal'))+'"><header><h2>'+esc(t('goal'))+'</h2><span>'+esc(t('goalMoney'))+'</span></header><div class="goals">'+target+'</div>'+(notes.length?'<p class="caption goal-note">'+notes.join('；')+'</p>':'')+'</section>';
}
export function renderGoals(snapshot,subject,locale='zh-CN') {
  const goals=validateGoals(snapshot,subject);
  if(goals.some(r=>r.actualScope!=='target_qualified')) throw new Error('Independent goal source required');
  return goalSection(goals,translator(locale));
}
export function renderKpis(snapshot,subject,locale='zh-CN') {
  return kpiSection(validateKpis(snapshot,subject),translator(locale));
}
export function bindDashboard(dashboard,{subject,validateConfig,decode,update,section='kpis',locale='zh-CN',canRead=()=>true,readTimeoutMs}) {
  const renderer=section==='kpis'?renderKpis:section==='goals'?renderGoals:null;
  if(!renderer) throw new Error('Unverified display section');
  let generation=0,closed=false;
  async function refresh() {
    if(closed) return;
    const id=++generation,read=readBudget(readTimeoutMs);
    update({status:'loading',html:''});
    try {
      if(canRead()!==true) throw new Error('Inactive view');
      const config=await read(()=>dashboard.getConfig());
      if(closed||id!==generation) return;
      if(canRead()!==true) throw new Error('Inactive view');
      if(validateConfig(config)!==true) throw new Error('Unverified config');
      const fingerprint=JSON.stringify(config);
      const raw=await read(()=>dashboard.getData());
      if(closed||id!==generation) return;
      if(canRead()!==true) throw new Error('Inactive view');
      const current=await read(()=>dashboard.getConfig());
      if(closed||id!==generation) return;
      if(canRead()!==true) throw new Error('Inactive view');
      if(validateConfig(current)!==true) throw new Error('Configuration changed');
      const html=renderer(decode(raw,JSON.parse(fingerprint)),subject,locale);
      if(!closed&&id===generation) update({status:'ready',html});
    } catch {
      if(!closed&&id===generation) update({status:'unavailable',html:''});
    }
  }
  const subscriptions=[dashboard.onDataChange(refresh),dashboard.onConfigChange(refresh)];
  const initial=refresh();
  return {initial,refresh,dispose(){closed=true;generation++;for(const sub of subscriptions) if(typeof sub==='function') sub();}};
}
