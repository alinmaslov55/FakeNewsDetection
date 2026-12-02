import { useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Flag,
  Loader2,
  Send,
  ThumbsUp,
} from 'lucide-react'
import type { FeedbackRequest } from '../types'

export interface FeedbackWidgetProps {
  predictedVerdict: 'REAL' | 'FAKE'
  onSubmitFeedback: (payload: FeedbackRequest) => void | Promise<void>
  resetKey?: string | number
}

const MAX_COMMENT_LENGTH = 1000

export function FeedbackWidget({
  predictedVerdict,
  onSubmitFeedback,
  resetKey,
}: FeedbackWidgetProps) {
  const currentResetToken = `${resetKey ?? ''}:${predictedVerdict}`
  const [prevResetToken, setPrevResetToken] = useState(currentResetToken)
  const [status, setStatus] = useState<'idle' | 'submitting' | 'confirmed'>('idle')
  const [activeAction, setActiveAction] = useState<'AGREE' | 'DISAGREE' | null>(null)
  const [isFlagging, setIsFlagging] = useState(false)
  const [comment, setComment] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  if (currentResetToken !== prevResetToken) {
    setPrevResetToken(currentResetToken)
    setStatus('idle')
    setActiveAction(null)
    setIsFlagging(false)
    setComment('')
    setErrorMessage(null)
  }

  const isSubmitting = status === 'submitting'

  const submitFeedback = async (
    userFeedback: 'AGREE' | 'DISAGREE',
    rawComment?: string
  ) => {
    if (status !== 'idle') {
      return
    }

    const trimmedComment = rawComment?.trim()
    const payload: FeedbackRequest = {
      predictedVerdict,
      userFeedback,
      ...(trimmedComment ? { comment: trimmedComment } : {}),
    }

    setStatus('submitting')
    setActiveAction(userFeedback)
    setErrorMessage(null)

    try {
      await onSubmitFeedback(payload)
      setStatus('confirmed')
      setIsFlagging(false)
      setActiveAction(null)
    } catch (err) {
      setStatus('idle')
      setActiveAction(null)
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to record your feedback right now. Please try again.'
      )
    }
  }

  const handleFlagSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void submitFeedback('DISAGREE', comment)
  }

  const handleCancelFlag = () => {
    if (isSubmitting) {
      return
    }
    setIsFlagging(false)
    setComment('')
    setErrorMessage(null)
  }

  if (status === 'confirmed') {
    return (
      <section
        aria-label="User feedback confirmation"
        className="w-full max-w-3xl bg-emerald-50/80 border border-emerald-200 rounded-2xl px-5 py-4 flex items-center gap-3 text-emerald-900 shadow-xs"
      >
        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
        <p className="text-sm font-medium">
          Thank you! Your feedback has been logged for model improvement.
        </p>
      </section>
    )
  }

  return (
    <section
      aria-label="User feedback"
      className="w-full max-w-3xl bg-white border border-slate-200 rounded-2xl shadow-xs p-5 sm:px-6 sm:py-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-sm font-medium text-slate-700">
          Does this assessment look accurate?
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void submitFeedback('AGREE')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting && activeAction === 'AGREE' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Looks Accurate
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            aria-expanded={isFlagging}
            onClick={() => {
              setIsFlagging(true)
              setErrorMessage(null)
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isFlagging
                ? 'border-rose-300 bg-rose-100 text-rose-900'
                : 'border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-100'
            }`}
          >
            <Flag className="w-3.5 h-3.5" aria-hidden="true" />
            Flag as Incorrect
          </button>
        </div>
      </div>

      {isFlagging && (
        <form
          onSubmit={handleFlagSubmit}
          className="mt-4 pt-4 border-t border-slate-100 space-y-3"
        >
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="feedback-comment-input"
                className="text-xs font-semibold text-slate-600"
              >
                Why do you think this prediction is wrong? (Optional)
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {comment.length} / {MAX_COMMENT_LENGTH}
              </span>
            </div>
            <textarea
              id="feedback-comment-input"
              rows={3}
              maxLength={MAX_COMMENT_LENGTH}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              disabled={isSubmitting}
              placeholder="Why do you think this prediction is wrong? (Optional)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-100 bg-slate-50/50 focus:bg-white transition-all resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleCancelFlag}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting && activeAction === 'DISAGREE' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Submitting...
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  Submit Flag
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {errorMessage && (
        <p
          role="alert"
          className="mt-3 flex items-center gap-1.5 text-xs font-medium text-rose-600"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          {errorMessage}
        </p>
      )}
    </section>
  )
}

export default FeedbackWidget
