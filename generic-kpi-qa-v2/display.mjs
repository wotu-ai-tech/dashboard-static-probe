export const PERIODS = ['昨日','本周','本月','本财季','本财年'];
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
export function renderKpis(snapshot,subject) {
  return kpiSection(validateKpis(snapshot,subject));
}
export function bindDashboard(dashboard,{subject,validateConfig,decode,update,section='kpis',canRead=()=>true}) {
  const renderer=section==='kpis'?renderKpis:null;
  if(!renderer) throw new Error('Unverified display section');
  let generation=0,closed=false;
  async function refresh() {
    if(closed) return;
    const id=++generation;
    update({status:'loading',html:''});
    try {
      if(canRead()!==true) throw new Error('Inactive view');
      const config=await dashboard.getConfig();
      if(closed||id!==generation) return;
      if(canRead()!==true) throw new Error('Inactive view');
      if(validateConfig(config)!==true) throw new Error('Unverified config');
      const fingerprint=JSON.stringify(config);
      const raw=await dashboard.getData();
      if(closed||id!==generation) return;
      if(canRead()!==true) throw new Error('Inactive view');
      const current=await dashboard.getConfig();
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
