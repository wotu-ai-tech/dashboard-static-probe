import {decodeTaggedGroup} from './tagged-group.mjs';
import {PERIODS} from './display.mjs';
const fail=reason=>{throw new Error(reason)};
function decimal(text,internal=false){
 const m=typeof text==='string'&&text.length<=128&&/^(-?)(0|[1-9]\d*)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(text);
 if(!m||(!internal&&m[4]!==undefined))fail('DECIMAL_FORMAT');
 const exponent=Number(m[4]||0);
 if(!Number.isInteger(exponent)||Math.abs(exponent)>324)fail('DECIMAL_EXPONENT');
 return {n:BigInt(m[1]+m[2]+(m[3]||'')),s:(m[3]||'').length-exponent};
}
function align(...values){
 const s=Math.max(...values.map(x=>x.s));
 return values.map(x=>x.n*10n**BigInt(s-x.s));
}
function displayNumber(text,shift=0){
 if(text===null)return null;
 const d=decimal(text);d.s+=shift;
 const value=Number(String(d.n)+'e'+String(-d.s));
 if(!Number.isFinite(value))fail('DISPLAY_PRECISION');
 const [x,y]=align(d,decimal(String(value),true));
 if(x!==y)fail('DISPLAY_PRECISION');
 return value;
}

// The pin protects the approved configuration against accidental or unauthorized
// rebinding. It is not an access token or a substitute for the host's ACL.
export function canonical(value){
 if(value===null||typeof value==='boolean'||typeof value==='string')return JSON.stringify(value);
 if(typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value)))
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
 fail('CONFIG_JSON');
}
export async function configPin(config){
 const bytes=new TextEncoder().encode(canonical(config));
 const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function makeAdapter(config,pin){
 if(typeof pin!=='string'||!/^[0-9a-f]{64}$/.test(pin)||await configPin(config)!==pin)fail('UNVERIFIED_CONFIG');
 const c=structuredClone(config),signature=canonical(c);
 const subject=c.customConfig?.subject;
 if(typeof subject!=='string'||!subject||c.customConfig.section!=='kpis'||c.customConfig.comparisonSource!=='none')fail('UNVERIFIED_PRESENTATION');
 if(!Array.isArray(c.dataConditions)||c.dataConditions.length!==1||!c.dataConditions[0]||c.dataConditions[0].dataRange?.type!=='VIEW'||c.dataConditions[0].groups?.length!==2||c.dataConditions[0].series!=='COUNTA')fail('UNVERIFIED_SHAPE');
 const keys=['昨日','本周','本月','财季','财年'];
 const validateConfig=v=>{try{return canonical(v)===signature}catch{return false}};
 function decode(raw,actual){
  if(!validateConfig(actual))fail('UNVERIFIED_CONFIG');
  if(!Array.isArray(raw)||!Array.isArray(raw[0]))fail('MATRIX_SHAPE');
  const prefix=subject+'|';
  const header=raw[0].map((cell,i)=>{
   if(i===0)return cell;
   if(!cell||typeof cell.value!=='string'||cell.value!==cell.text||!cell.value.startsWith(prefix))fail('SUBJECT_SCOPE');
   const tag=cell.value.slice(prefix.length);return {value:tag,text:tag};
  });
  const values=decodeTaggedGroup([header,...raw.slice(1)],keys,1);
  return {subject,kpis:keys.map((k,i)=>({subject,period:PERIODS[i],actualWan:displayNumber(values[k]),yoyPercent:null,momPercent:null}))};
 }
 return {subject,section:'kpis',config:structuredClone(c),validateConfig,decode};
}
