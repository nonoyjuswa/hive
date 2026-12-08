import { useState, type FormEvent } from 'react'
import { Star } from 'lucide-react'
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
    try {
      const { data, error: rpcError } = await supabase.rpc('submit_review', {
        p_rating: rating,
        p_comment: comment.trim() || null,
      })
      if (rpcError) throw rpcError
      const result = data as { ok?: boolean; reason?: string } | null
      if (!result?.ok) {
        setError(result?.reason === 'invalid_rating' ? 'Choose a rating from 1 to 5.' : 'The review could not be sent.')
        return
      }
      setSubmitted(true)
    } catch (submitError) {
      console.error('Unable to submit system review:', submitError)
      setError('Your review could not be sent. Try again.')
    } finally {
      setSaving(false)
    }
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
            <div role="radiogroup" aria-label="Rating" className="mt-1 flex gap-1">
              {[1, 2, 3, 4, 5].map((value) => (
                <label key={value} className="flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-lg border border-slate-200 has-[:checked]:border-amber-500 has-[:checked]:bg-amber-50 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-slate-950">
                  <input
                    className="sr-only"
                    type="radio"
                    name="review-rating"
                    value={value}
                    aria-label={`${value} out of 5 stars`}
                    checked={rating === value}
                    onChange={() => {
                      setRating(value)
                      setError(null)
                    }}
                  />
                  <Star
                    aria-hidden="true"
                    size={24}
                    className={value <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-400'}
                  />
                </label>
              ))}
            </div>
          </fieldset>
          {rating > 0 && (
            <>
              <label className="block text-sm font-medium text-slate-700">Comment (optional)
                <textarea maxLength={500} rows={2} value={comment} onChange={(event) => setComment(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
              <button type="submit" disabled={saving} className="min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Sending…' : 'Submit review'}</button>
            </>
          )}
        </form>
      )}
    </section>
  )
}
