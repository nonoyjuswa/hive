import type { Organization, OfficerPermissions, ClearanceCategory } from '../../types/database'
import { summarizePermissions, validatePermissions } from '../../utils/permissions'
import { CLEARANCE_LEVELS } from '../../utils/levels'

interface Props { value:OfficerPermissions; organizations:Organization[]; onChange:(value:OfficerPermissions)=>void }
export function OfficerScopeEditor({value,organizations,onChange}:Props) {
  function toggleCategory(category:ClearanceCategory) {
    const categories=value.categories.includes(category)?value.categories.filter((x)=>x!==category):[...value.categories,category]
    onChange({...value,categories})
  }
  function toggleOrg(id:string) {
    onChange({...value,orgs:value.orgs.includes(id)?value.orgs.filter((x)=>x!==id):[...value.orgs,id]})
  }
  const valid=validatePermissions(value)
  return <div className="space-y-4">
    <fieldset><legend className="text-sm font-semibold text-slate-800">Categories</legend>
      <div className="mt-2 space-y-2">
        {CLEARANCE_LEVELS.map(({ category, label }) =>
          <label key={category} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 px-3"><input type="checkbox" checked={value.categories.includes(category)} onChange={()=>toggleCategory(category)} className="size-5"/>{label}</label>)}
      </div>
    </fieldset>
    {value.categories.includes('minor_org') && <fieldset><legend className="text-sm font-semibold text-slate-800">Organizations</legend>
      <div className="mt-2 space-y-2">{organizations.map((org)=><label key={org.id} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 px-3"><input type="checkbox" checked={value.orgs.includes(org.id)} onChange={()=>toggleOrg(org.id)} className="size-5"/>{org.name}</label>)}</div>
    </fieldset>}
    {([
      ['can_edit_financial','Can edit financial items (fees and penalties)'],
      ['can_edit_requirements','Can edit requirements'],
    ] as const).map(([key,label])=><label key={key} className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-800">
      {label}<input type="checkbox" checked={value[key]} onChange={(e)=>onChange({...value,[key]:e.target.checked})} className="size-5"/>
    </label>)}
    <p className="rounded-xl bg-slate-100 px-3 py-3 text-sm text-slate-700">{valid?summarizePermissions(value,organizations):'Complete the permission values before saving.'}</p>
  </div>
}
