import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

interface ConfirmDialogProps {
  title:string
  description:string
  confirmLabel:string
  typeToConfirm?:string
  onConfirm:()=>void|Promise<void>
  onClose:()=>void
  danger?:boolean
}
export function ConfirmDialog({title,description,confirmLabel,typeToConfirm,onConfirm,onClose,danger=true}:ConfirmDialogProps) {
  const [text,setText]=useState('')
  const [pending,setPending]=useState(false)
  const inputRef=useRef<HTMLInputElement>(null)
  useEffect(() => { inputRef.current?.focus(); return () => {} },[])
  async function confirm() {
    if(typeToConfirm && text!==typeToConfirm) return
    setPending(true); await onConfirm(); setPending(false)
  }
  return <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/45 p-0 md:items-center md:p-6" onMouseDown={(e)=>{if(e.target===e.currentTarget&&!pending)onClose()}}>
    <section role="dialog" aria-modal="true" className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl md:rounded-2xl">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
        <button type="button" aria-label="Close" onClick={onClose} disabled={pending} className="flex size-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"><X size={18}/></button>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-600">{description}</p>
      {typeToConfirm && <label className="mt-4 block text-sm font-medium text-slate-800">Type <strong>{typeToConfirm}</strong> to confirm
        <input ref={inputRef} value={text} onChange={(e)=>setText(e.target.value)} className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 px-3 text-base"/>
      </label>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} disabled={pending} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold">Cancel</button>
        <button type="button" onClick={()=>void confirm()} disabled={pending||(Boolean(typeToConfirm)&&text!==typeToConfirm)} className={`min-h-12 rounded-xl px-4 text-sm font-semibold text-white ${danger?'bg-rose-700 hover:bg-rose-800':'bg-slate-950'}`}>{pending?'Working…':confirmLabel}</button>
      </div>
    </section>
  </div>
}
