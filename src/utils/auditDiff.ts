export interface AuditDiff { key:string; before:string; after:string }
function format(value:unknown):string {
  if(value===null||value===undefined)return 'None'
  if(typeof value==='object') return JSON.stringify(value)
  return String(value)
}
export function diffValues(oldValue:Record<string,unknown>|null,newValue:Record<string,unknown>|null):AuditDiff[] {
  const keys=Array.from(new Set([...(oldValue?Object.keys(oldValue):[]),...(newValue?Object.keys(newValue):[])]))
  return keys.filter((key)=>key!=='updated_at'&&!Object.is(oldValue?.[key] ?? null,newValue?.[key] ?? null))
    .map((key)=>({key,before:format(oldValue?.[key] ?? null),after:format(newValue?.[key] ?? null)}))
}
