import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabaseClient'

export function ReviewForm() {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    const { data, error: rpcError } = await supabase.rpc('submit_review', {
      p_rating: rating,
      p_comment: comment.trim() || null,
    })
    setSaving(false)
    if (rpcError) {
      console.error('Unable to submit system review:', rpcError)
      setError('Your review could not be sent. Try again.')
      return
    }
    const result = data as { ok?: boolean; reason?: string } | null
    if (!result?.ok) {
      setError(result?.reason === 'invalid_rating' ? 'Choose a rating from 1 to 5.' : 'The review could not be sent.')
      return
    }
    setSubmitted(true)
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">Review this system</h2>
      {submitted ? (
        <p role="status" className="mt-2 text-sm text-emerald-800">Thank you for your feedback.</p>
      ) : (
        <form onSubmit={submit} className="mt-3 space-y-3">
          <fieldset>
            <legend className="text-sm font-medium text-slate-700">Rating</legend>
            <div className="mt-1 flex gap-1">
              {[1, 2, 3, 4, 5].map((value) => (
                <label key={value} className="flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-slate-200 has-[:checked]:border-slate-950 has-[:checked]:bg-slate-100">
                  <input className="sr-only" type="radio" name="review-rating" value={value} checked={rating === value} onChange={() => setRating(value)} />
                  <span className="text-sm font-semibold">{value}<span className="sr-only"> out of 5</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-medium text-slate-700">Comment (optional)
            <textarea maxLength={500} rows={2} value={comment} onChange={(event) => setComment(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
          </label>
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
          <button type="submit" disabled={saving || rating === 0} className="min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Sending…' : 'Submit review'}</button>
        </form>
      )}
    </section>
  )
}
