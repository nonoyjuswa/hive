export function PrivacyNotice() {
  return (
    <details className="rounded-2xl border border-slate-200 bg-white">
      <summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-slate-800">
        Privacy notice
      </summary>
      <div className="border-t border-slate-200 px-4 py-4 text-sm leading-6 text-slate-600">
        <p>This tracker stores and displays:</p>
        <ul className="mt-2 list-disc pl-5">
          <li>Student number, name, and regular or irregular status</li>
          <li>Requirement and payment status, receipt reference, date, and amount</li>
          <li>An optional PIN stored as a cryptographic hash</li>
        </ul>
        <p className="mt-3">The student, the Mayor, and authorized officers or the Treasurer can see the relevant records. Data is used for class clearance tracking.</p>
        <p className="mt-2">Ask the Mayor to correct or delete incorrect data.</p>
      </div>
    </details>
  )
}
