import { useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, Plus, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStudentsAdmin } from '../hooks/useStudentsAdmin'
import { ConfirmDialog } from '../components/admin/ConfirmDialog'
import type { Student } from '../types/database'

export default function AdminStudents(){
 const hook=useStudentsAdmin()
 const [showArchived,setShowArchived]=useState(false)
 const [query,setQuery]=useState('')
 const [sheet,setSheet]=useState<Student|null|undefined>(undefined)
 const [deleteStudent,setDeleteStudent]=useState<Student|null>(null)
 const [fullName,setFullName]=useState('')
 const [number,setNumber]=useState('')
 const [formError,setFormError]=useState<string|null>(null)
 const [deleteError,setDeleteError]=useState<string|null>(null)
 const [saving,setSaving]=useState(false)
 const visible=useMemo(()=>hook.students.filter((s)=>(showArchived||s.is_active)&&(`${s.full_name} ${s.student_number}`.toLowerCase().includes(query.trim().toLowerCase()))),[hook.students,showArchived,query])
 function open(student?:Student){ setSheet(student ?? null); setFullName(student?.full_name??''); setNumber(student?.student_number??''); setFormError(null) }
 async function submit(e:FormEvent){e.preventDefault();setFormError(null)
  if(!fullName.trim()||!number.trim()){setFormError('Enter both a full name and student number.');return}
  setSaving(true)
  const result=sheet?.id?await hook.edit(sheet.id,fullName.trim(),number.trim()):await hook.add(fullName.trim(),number.trim())
  setSaving(false)
  if(!result.ok){setFormError(result.error);return} setSheet(undefined)
 }
 async function toggle(s:Student){await hook.setArchived(s.id,!s.is_active)}
 return <main className="min-h-screen bg-slate-50">
  <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between px-4"><Link to="/admin" className="flex min-h-12 items-center gap-2 text-sm font-semibold"><ArrowLeft size={18}/>Back to dashboard</Link><button onClick={()=>open()} className="flex min-h-12 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white"><Plus size={18}/>Add student</button></div></header>
  <div className="mx-auto max-w-7xl px-4 py-6">
   <h1 className="text-2xl font-semibold">Manage students</h1>
   <div className="mt-5 flex flex-col gap-3 sm:flex-row"><input aria-label="Search students" value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Search name or student number" className="h-12 flex-1 rounded-xl border border-slate-300 px-3"/><label className="flex min-h-12 items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(e)=>setShowArchived(e.target.checked)} className="size-5"/>Show archived</label></div>
   {hook.error&&<p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-900">{hook.error}</p>}
   <div className="mt-4 space-y-3">{visible.map((s)=><article key={s.id} className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{s.full_name}</p><p className="text-sm text-slate-500">ID: {s.student_number}</p></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${s.is_active?'bg-emerald-100 text-emerald-800':'bg-slate-100 text-slate-600'}`}>{s.is_active?'Active':'Archived'}</span></div><div className="mt-3 flex flex-wrap gap-2"><button onClick={()=>open(s)} className="min-h-12 rounded-xl border px-4 text-sm font-semibold">Edit</button><button onClick={()=>void toggle(s)} className="min-h-12 rounded-xl border px-4 text-sm font-semibold">{s.is_active?'Archive':'Restore'}</button>{!s.is_active&&<button onClick={()=>setDeleteStudent(s)} className="min-h-12 rounded-xl border border-rose-200 px-4 text-sm font-semibold text-rose-700">Permanently delete</button>}</div></article>)}</div>
  </div>
  {sheet!==undefined&&<div className="fixed inset-0 z-[60] flex items-end bg-slate-950/45 md:items-center md:justify-center"><section role="dialog" className="w-full max-w-lg rounded-t-2xl bg-white p-5 md:rounded-2xl"><div className="flex justify-between"><h2 className="text-lg font-semibold">{sheet?'Edit student':'Add student'}</h2><button aria-label="Close" onClick={()=>setSheet(undefined)} className="flex size-11 items-center justify-center"><X/></button></div><form onSubmit={submit} className="mt-4 space-y-4"><label className="block text-sm font-medium">Full name<input required value={fullName} onChange={(e)=>setFullName(e.target.value)} className="mt-1 h-12 w-full rounded-xl border px-3"/></label><label className="block text-sm font-medium">Student number<input required value={number} onChange={(e)=>setNumber(e.target.value)} className="mt-1 h-12 w-full rounded-xl border px-3"/></label>{formError&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900">{formError}</p>}<button disabled={saving} className="min-h-12 w-full rounded-xl bg-slate-950 text-sm font-semibold text-white">{saving?'Saving…':'Save student'}</button></form></section></div>}
  {deleteStudent&&<ConfirmDialog title="Permanently delete student?" description={`Deleting ${deleteStudent.full_name} also permanently deletes their clearance items and history. This cannot be undone.`} confirmLabel="Delete permanently" typeToConfirm={deleteStudent.student_number} error={deleteError} onClose={()=>{setDeleteStudent(null);setDeleteError(null)}} onConfirm={async()=>{setDeleteError(null);const r=await hook.remove(deleteStudent.id);if(r.ok)setDeleteStudent(null);else setDeleteError(r.error)}}/>}
 </main>
}
