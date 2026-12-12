import {readBudget,ReadTimeout} from './deadline.mjs';
import {canonical,configPin,makeAdapter} from './adapter.mjs';
const MARK='five-period-tagged-market-v1';
const fail=()=>{throw Error('INVALID_MARKET_CONFIGURATION')};
const str=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\u0000-\u001f]/.test(x);
const exactKeys=(o,keys)=>o&&typeof o==='object'&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function configFromSelection(x){
 if(!['kpis','goals'].includes(x.section)||!['tableId','viewId','viewName','periodField','tagField','subject'].every(k=>str(x[k]))||x.periodField===x.tagField||x.subject.includes('|'))fail();
 return {dataConditions:[{tableId:x.tableId,dataRange:{type:'VIEW',viewId:x.viewId,viewName:x.viewName},groups:[{fieldId:x.periodField},{fieldId:x.tagField,mode:'enumerated'}],series:'COUNTA'}],customConfig:{schema:MARK,subject:x.subject,section:x.section,comparisonSource:'none',sourceContract:MARK}};
}
export function validateMarket(c){
 if(!exactKeys(c,['dataConditions','customConfig'])||!exactKeys(c.customConfig,['schema','subject','section','comparisonSource','sourceContract'])||!Array.isArray(c.dataConditions)||c.dataConditions.length!==1)fail();
 const d=c.dataConditions[0],a=c.customConfig;
 if(!d||!d.dataRange||!Array.isArray(d.groups)||d.groups.length!==2)fail();
 const expected=configFromSelection({tableId:d.tableId,viewId:d.dataRange.viewId,viewName:d.dataRange.viewName,periodField:d.groups[0]?.fieldId,tagField:d.groups[1]?.fieldId,subject:a.subject,section:a.section});
 if(canonical(c)!==canonical(expected))fail();
 return expected;
}
export async function seal(c){
 const config=validateMarket(c);
 return {...config,customConfig:{...config.customConfig,integrityPin:await configPin(config)}};
}
export async function unseal(c){
 if(!c||!c.customConfig||!Object.hasOwn(c.customConfig,'integrityPin'))fail();
 const {integrityPin,...customConfig}=c.customConfig;
 const config=validateMarket({...c,customConfig});
 if(!/^[0-9a-f]{64}$/.test(integrityPin??'')||await configPin(config)!==integrityPin)fail();
 return {config,pin:integrityPin};
}
export async function marketAdapter(c,locale){
 const config=validateMarket(c);
 return {...await makeAdapter(config,await configPin(config)),locale};
}
export function wrapDashboard(d,adapter){
 const assertConfig=c=>{if(!adapter.validateConfig(c))fail()};
 return {get state(){return d.state},
 async getConfig(){const c=await d.getConfig();if(d.state==='Create')return c;const {config}=await unseal(c);assertConfig(config);return config},
 async getPreviewData(condition){if(!['Create','Config'].includes(d.state)||canonical(condition)!==canonical(adapter.config.dataConditions[0]))fail();return d.getPreviewData(condition)},
 async saveConfig(c){assertConfig(c);const state=d.state;if(!['Create','Config'].includes(state))fail();const next=await seal(c);let old;try{old=await readBudget()(()=>d.getConfig())}catch(e){if(e instanceof ReadTimeout||state!=='Create')throw e}if(d.state!==state)fail();if(state==='Create'){if(old!=null&&!(Array.isArray(old.dataConditions)&&old.dataConditions.length===0&&(!old.customConfig||Object.keys(old.customConfig).length===0)))fail()}else{const previous=await unseal(old);assertConfig(previous.config)}if(d.state!==state)fail();return d.saveConfig(next)},
 async getData(){if(!['View','FullScreen'].includes(d.state))fail();return d.getData()},
 onDataChange:f=>d.onDataChange(f),onConfigChange:f=>d.onConfigChange(f),setRendered:()=>d.setRendered()
 };
}
