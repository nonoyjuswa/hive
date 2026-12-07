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
  error?:string|null
}
export function ConfirmDialog({title,description,confirmLabel,typeToConfirm,onConfirm,onClose,danger=true,error=null}:ConfirmDialogProps) {
  const [text,setText]=useState('')
  const [pending,setPending]=useState(false)
  const inputRef=useRef<HTMLInputElement>(null)
  const dialogRef=useRef<HTMLElement>(null)
  const closeRef=useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const previousFocus=document.activeElement as HTMLElement|null
    if (inputRef.current) inputRef.current.focus()
    else closeRef.current?.focus()
    const handleKeyDown=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&!pending){onClose();return}
      if(event.key !== 'Tab'||!dialogRef.current)return
      const elements=Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])'))
      if(elements.length===0)return
      const first=elements[0]; const last=elements[elements.length-1]
      if(event.shiftKey&&document.activeElement===first){event.preventDefault(); last.focus()}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault(); first.focus()}
    }
    document.addEventListener('keydown',handleKeyDown)
    return ()=>{document.removeEventListener('keydown',handleKeyDown);previousFocus?.focus()}
  },[onClose,pending])
  async function confirm() {
    if(typeToConfirm && text!==typeToConfirm) return
    setPending(true); await onConfirm(); setPending(false)
  }
  return <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/45 p-0 md:items-center md:p-6" onMouseDown={(e)=>{if(e.target===e.currentTarget&&!pending)onClose()}}>
    <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title" className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl md:rounded-2xl">
      <div className="flex items-start justify-between gap-3">
        <h2 id="confirm-dialog-title" className="text-lg font-semibold text-slate-950">{title}</h2>
        <button ref={closeRef} type="button" aria-label="Close" onClick={onClose} disabled={pending} className="flex size-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"><X size={18}/></button>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-600">{description}</p>
      {error&&<p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-900">{error}</p>}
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
