import { useState, type FormEvent } from 'react'
import { ArrowLeft, Plus, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useOrganizations } from '../hooks/useOrganizations'
import { ConfirmDialog } from '../components/admin/ConfirmDialog'
import type { Organization } from '../types/database'

export default function AdminOrganizations(){
 const hook=useOrganizations(); const [sheet,setSheet]=useState<Organization|null|undefined>(undefined)
 const [name,setName]=useState(''); const [error,setError]=useState<string|null>(null); const [deleteOrg,setDeleteOrg]=useState<Organization|null>(null)
 const [deleteError,setDeleteError]=useState<string|null>(null)
 function open(org?:Organization){setSheet(org);setName(org?.name??'');setError(null)}
 async function submit(e:FormEvent){e.preventDefault();if(!name.trim()){setError('Enter an organization name.');return}const r=await hook.save(name.trim(),sheet?.id);if(!r.ok)setError(r.error);else setSheet(undefined)}
 return <main className="min-h-screen bg-slate-50"><header className="border-b border-slate-200 bg-white"><div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between px-4"><Link to="/admin" className="flex min-h-12 items-center gap-2 text-sm font-semibold"><ArrowLeft size={18}/>Back</Link><button onClick={()=>open()} className="flex min-h-12 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white"><Plus size={18}/>Add organization</button></div></header>
 <div className="mx-auto max-w-5xl px-4 py-6"><h1 className="text-2xl font-semibold">Organizations</h1>{hook.error&&<p role="alert" className="mt-4 text-sm text-rose-700">{hook.error}</p>}<div className="mt-5 space-y-3">{hook.organizations.map((org)=><article key={org.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"><p className="font-semibold">{org.name}</p><div className="flex gap-2"><button onClick={()=>open(org)} className="min-h-12 rounded-xl border px-4 text-sm font-semibold">Rename</button><button onClick={()=>setDeleteOrg(org)} className="min-h-12 rounded-xl border border-rose-200 px-4 text-sm font-semibold text-rose-700">Delete</button></div></article>)}</div></div>
 {sheet!==undefined&&<div className="fixed inset-0 z-[60] flex items-end bg-slate-950/45 md:items-center md:justify-center"><section role="dialog" className="w-full max-w-md rounded-t-2xl bg-white p-5 md:rounded-2xl"><div className="flex justify-between"><h2 className="text-lg font-semibold">{sheet?'Rename organization':'Add organization'}</h2><button onClick={()=>setSheet(undefined)} className="size-11"><X/></button></div><form onSubmit={submit} className="mt-4 space-y-4"><input aria-label="Organization name" value={name} onChange={(e)=>setName(e.target.value)} className="h-12 w-full rounded-xl border px-3"/>{error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}<button className="min-h-12 w-full rounded-xl bg-slate-950 text-sm font-semibold text-white">Save</button></form></section></div>}
 {deleteOrg&&<ConfirmDialog title={`Delete ${deleteOrg.name}?`} description="If clearance items still reference this organization, deletion will be blocked." confirmLabel="Delete organization" error={deleteError} onClose={()=>{setDeleteOrg(null);setDeleteError(null)}} onConfirm={async()=>{setDeleteError(null);const r=await hook.remove(deleteOrg.id);if(r.ok)setDeleteOrg(null);else setDeleteError(r.error)}}/>}
 </main>
}
