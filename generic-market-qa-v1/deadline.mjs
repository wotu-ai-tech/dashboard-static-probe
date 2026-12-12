// Bound read operations only; a timed-out read cannot publish a late result.
export class ReadTimeout extends Error {
 constructor(){super('READ_TIMEOUT');this.name='ReadTimeout'}
}
export function readBudget(ms=12000){
 if(!Number.isFinite(ms)||ms<=0)throw new Error('Invalid read budget');
 const end=performance.now()+ms;
 return async operation=>{
  const remaining=end-performance.now();
  if(remaining<=0)throw new ReadTimeout();
  let timer;
  try{
   return await Promise.race([
    Promise.resolve().then(operation),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new ReadTimeout()),remaining)})
   ]);
  }finally{clearTimeout(timer)}
 };
}
