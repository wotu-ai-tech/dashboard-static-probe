import {readBudget} from './deadline.mjs';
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
export function percentText(x) {
  return x === null ? '暂不可比' : (x > 0 ? '+' : '') + numberText(x) + '%';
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
const val=x=>'<span title="'+esc(x===null?'暂无有效数据':String(x))+'">'+esc(numberText(x))+'</span>';
function comparison(label,x) {
  const cls=x===null?'muted':x>0?'up':x<0?'down':'neutral';
  return '<div class="comparison"><span>'+label+'</span><span class="'+cls+'">'+esc(percentText(x))+'</span></div>';
}
function kpiSection(kpis) {
  // Show a shared empty comparison state only when every comparison is absent.
  // A valid zero is still a comparison; partially available data stays per period.
  const hasComparisons=kpis.some(r=>r.yoyPercent!==null||r.momPercent!==null);
  const cards=kpis.map(r=>'<article class="card"><h3>'+r.period+'</h3><div class="amount">'+val(r.actualWan)+'</div>'+(hasComparisons?comparison('同比',r.yoyPercent)+comparison('环比',r.momPercent):'')+'</article>').join('');
  const note=hasComparisons?'':'<p class="caption comparison-note">同比、环比暂不可比</p>';
  return '<section aria-label="净成交"><header><h2>净成交额</h2><span>单位：万元</span></header><div class="kpis">'+cards+'</div>'+note+'</section>';
}
function goalSection(goals) {
  // Display scale only; use the same zero and 100% references on all cards.
  const rates=goals.filter(r=>r.completionPercent!==null).map(r=>r.completionPercent);
  const lo=Math.min(0,...rates),hi=Math.max(100,...rates);
  const unit=Math.max(Math.abs(lo),Math.abs(hi));
  const pos=x=>100*((x/unit)-(lo/unit))/((hi/unit)-(lo/unit));
  const target=goals.map(r=>{
    const valid=r.completionPercent!==null;
    const absolute=r.gapWan===null?null:Math.abs(r.gapWan);
    const gapAmount=absolute===null?'':absolute<0.005?numberText(absolute*10000)+' 元':numberText(absolute)+' 万';
    const gap=r.gapWan===null?'—':r.gapWan>0?'还差 '+gapAmount:r.gapWan<0?'超额 '+gapAmount:'已达目标';
    const bar=valid?'<div class="bullet" role="img" aria-label="完成率 '+esc(numberText(r.completionPercent))+'%；参照目标100%"><div class="track"><i class="actual-fill" data-left="'+Math.min(pos(0),pos(r.completionPercent))+'" data-width="'+Math.abs(pos(r.completionPercent)-pos(0))+'"></i><b class="zero-mark" data-left="'+pos(0)+'"></b><b class="target-mark" data-left="'+pos(100)+'"></b></div></div>':'<div class="unavailable">'+(r.targetWan===null?'未设有效目标':r.actualWan===null?'暂无有效实绩':'暂不可计算')+'</div>';
    const qualifier=r.actualScope==='target_qualified'?'目标口径实绩':'实际净成交';
    return '<article class="card goal"><div class="goal-head"><h3>'+r.period+'</h3><div class="goal-rate"><span>完成率</span><strong>'+esc(valid?numberText(r.completionPercent)+'%':'—')+'</strong></div></div><div class="goal-amounts"><div title="'+qualifier+'"><span>实际完成</span>'+val(r.actualWan)+'</div><div><span>目标</span>'+val(r.targetWan)+'</div></div><div class="goal-progress">'+bar+'<div class="goal-gap">'+esc(r.gapWan===null?'差额 —':gap)+'</div></div></article>';

  }).join('');
  const notes=[goals.some(r=>r.actualScope==='target_qualified')?'实际完成额按目标口径统计':'',rates.length?'深色标线：目标 100%':''].filter(Boolean);
  return '<section aria-label="目标达成"><header><h2>目标达成</h2><span>金额：万元</span></header><div class="goals">'+target+'</div>'+(notes.length?'<p class="caption goal-note">'+notes.join('；')+'</p>':'')+'</section>';
}
export function renderGoals(snapshot,subject) {
  const goals=validateGoals(snapshot,subject);
  if(goals.some(r=>r.actualScope!=='target_qualified')) throw new Error('Independent goal source required');
  return goalSection(goals);
}
export function renderKpis(snapshot,subject) {
  return kpiSection(validateKpis(snapshot,subject));
}
export function bindDashboard(dashboard,{subject,validateConfig,decode,update,section='kpis',canRead=()=>true,readTimeoutMs}) {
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
      const html=renderer(decode(raw,JSON.parse(fingerprint)),subject);
      if(!closed&&id===generation) update({status:'ready',html});
    } catch {
      if(!closed&&id===generation) update({status:'unavailable',html:''});
    }
  }
  const subscriptions=[dashboard.onDataChange(refresh),dashboard.onConfigChange(refresh)];
  const initial=refresh();
  return {initial,refresh,dispose(){closed=true;generation++;for(const sub of subscriptions) if(typeof sub==='function') sub();}};
}
