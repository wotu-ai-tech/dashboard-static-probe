// QA-derived decoder for Feishu's observed text-group/COUNTA matrix.
// No SDK calls or access-control assumptions. Retains decimal text exactly.
const fail=reason=>{throw new Error(reason)};
const groupText=cell=>{
  if(!cell||typeof cell.value!=='string'||cell.text!==cell.value)fail('GROUP_TEXT_UNVERIFIED');
  return cell.value;
};
export function decodeTaggedGroup(raw,expectedKeys,arity=1){
  if(!Number.isSafeInteger(arity)||arity<1)fail('METRIC_ARITY');
  if(!Array.isArray(expectedKeys)||!expectedKeys.length||
     expectedKeys.some(k=>typeof k!=='string'||!k)||new Set(expectedKeys).size!==expectedKeys.length)
    fail('SCOPE_UNVERIFIED');
  if(!Array.isArray(raw)||raw.length!==expectedKeys.length+1||!Array.isArray(raw[0])||
     raw[0].length<2||raw[0].length>expectedKeys.length+1||
     !raw.every(row=>Array.isArray(row)&&row.length===raw[0].length))fail('MATRIX_SHAPE');
  const tags=raw[0].slice(1).map(groupText);
  if(new Set(tags).size!==tags.length)fail('DUPLICATE_TAG');
  const parse=tag=>{
    if(tag==='M')return null;
    if(!/^V:-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(tag))fail('UNKNOWN_TAG');
    return tag.slice(2);
  };
  const decimals=tags.map(tag=>{
    const parts=tag.split('|');
    if(parts.length!==arity)fail('METRIC_ARITY');
    const values=parts.map(parse);
    return arity===1?values[0]:values;
  });
  const result=new Map(),used=new Set(),allowed=new Set(expectedKeys);
  for(const row of raw.slice(1)){
    const key=groupText(row[0]);
    if(!allowed.has(key)||result.has(key))fail('ROW_SCOPE');
    const matches=[];
    for(let i=1;i<row.length;i++){
      const cell=row[i];
      if(!cell||!Object.hasOwn(cell,'value'))fail('COUNT_SHAPE');
      if(cell.value===1)matches.push(i-1);
      else if(cell.value!==null)fail('ROW_CARDINALITY');
    }
    if(matches.length!==1)fail('ROW_CARDINALITY');
    used.add(matches[0]);result.set(key,decimals[matches[0]]);
  }
  if(result.size!==allowed.size||used.size!==tags.length)fail('INCOMPLETE_MATRIX');
  return Object.fromEntries(expectedKeys.map(k=>[k,result.get(k)]));
}

