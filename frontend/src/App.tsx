import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, RefreshCw, ShieldCheck, Sparkles, X } from 'lucide-react'
import { FeedbackWidget } from './components/FeedbackWidget'
import { HighlightedArticleView } from './components/HighlightedArticleView'
import { NewsInputForm } from './components/NewsInputForm'
import { PredictionResultCard } from './components/PredictionResultCard'
import { ApiError, analyzeNews, checkHealth, submitFeedback } from './services/api'
import type { FeedbackRequest, PredictionRequest, PredictionResponse } from './types'

interface PredictionState {
  id: number
  result: PredictionResponse
  sourceUrl?: string
}

type BackendHealthStatus = 'checking' | 'ready' | 'degraded' | 'offline'

const HEALTH_BADGE_CONFIG: Record<
  BackendHealthStatus,
  { label: string; badgeClasses: string; dotClasses: string }
> = {
  checking: {
    label: 'Checking API...',
    badgeClasses: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClasses: 'bg-slate-400 animate-pulse',
  },
  ready: {
    label: 'API Online \u2022 Model Ready',
    badgeClasses: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClasses: 'bg-emerald-500 animate-pulse',
  },
  degraded: {
    label: 'API Online \u2022 Model Not Loaded',
    badgeClasses: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClasses: 'bg-amber-500',
  },
  offline: {
    label: 'Backend Offline',
    badgeClasses: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClasses: 'bg-rose-500',
  },
}

export function App() {
  const [prediction, setPrediction] = useState<PredictionState | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [healthStatus, setHealthStatus] = useState<BackendHealthStatus>('checking')

  const predictionCounterRef = useRef(0)
  const activeRequestControllerRef = useRef<AbortController | null>(null)

  const refreshHealth = useCallback(async (signal?: AbortSignal) => {
    try {
      const health = await checkHealth(signal)
      if (health.status === 'healthy' && health.model_loaded === false) {
        setHealthStatus('degraded')
      } else if (health.status === 'healthy') {
        setHealthStatus('ready')
      } else {
        setHealthStatus('degraded')
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return
      }
      setHealthStatus('offline')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    checkHealth(controller.signal)
      .then((health) => {
        if (health.status === 'healthy' && health.model_loaded === false) {
          setHealthStatus('degraded')
        } else if (health.status === 'healthy') {
          setHealthStatus('ready')
        } else {
          setHealthStatus('degraded')
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        setHealthStatus('offline')
      })

    return () => {
      controller.abort()
      activeRequestControllerRef.current?.abort()
    }
  }, [])

  const handleSubmit = async (payload: PredictionRequest) => {
    activeRequestControllerRef.current?.abort()
    const controller = new AbortController()
    activeRequestControllerRef.current = controller

    setIsLoading(true)
    setErrorMessage(null)

    try {
      const result = await analyzeNews(payload, controller.signal)
      predictionCounterRef.current += 1
      setPrediction({
        id: predictionCounterRef.current,
        result,
        sourceUrl: payload.url,
      })
      setHealthStatus('ready')
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return
      }

      if (err instanceof ApiError) {
        setErrorMessage(err.message)
        if (err.status === 503) {
          setHealthStatus('degraded')
        } else if (err.status === undefined) {
          setHealthStatus('offline')
        }
      } else if (err instanceof Error && err.message) {
        setErrorMessage(err.message)
      } else {
        setErrorMessage('An unexpected error occurred while analyzing the article.')
      }
    } finally {
      if (activeRequestControllerRef.current === controller) {
        activeRequestControllerRef.current = null
        setIsLoading(false)
      }
    }
  }

  const handleClear = () => {
    activeRequestControllerRef.current?.abort()
    activeRequestControllerRef.current = null
    setIsLoading(false)
    setPrediction(null)
    setErrorMessage(null)
  }

  const handleFeedbackSubmit = async (payload: FeedbackRequest) => {
    const enrichedPayload: FeedbackRequest = {
      ...payload,
      ...(prediction?.sourceUrl ? { url: prediction.sourceUrl } : {}),
      ...(prediction?.result.text ? { text: prediction.result.text } : {}),
      ...(typeof prediction?.result.confidence === 'number'
        ? { confidence: prediction.result.confidence }
        : {}),
    }
    await submitFeedback(enrichedPayload)
  }

  const healthBadge = HEALTH_BADGE_CONFIG[healthStatus]

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Navigation Header */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-600 text-white rounded-xl shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-base text-slate-900 tracking-tight block">
                Fake News Detector
              </span>
              <span className="text-[11px] text-slate-500 block -mt-0.5">
                NLP & Machine Learning Credibility System
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setHealthStatus('checking')
                void refreshHealth()
              }}
              title="Check backend health status"
              className={`text-xs px-2.5 py-1 font-medium rounded-full border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${healthBadge.badgeClasses}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${healthBadge.dotClasses}`} />
              <span>{healthBadge.label}</span>
              {healthStatus === 'offline' && (
                <RefreshCw className="w-3 h-3 ml-0.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-10 sm:py-14 flex flex-col items-center">
        {/* Hero Section */}
        <div className="text-center max-w-xl mx-auto mb-8">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-xs font-semibold mb-3 border border-blue-200/60">
            <Sparkles className="w-3.5 h-3.5 text-blue-600" />
            Credibility Verdict & Explainability
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight mb-3">
            Verify News Credibility
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Submit a live news article URL or paste paragraph text to evaluate linguistic credibility,
            inspect influential keywords, and review model confidence.
          </p>
        </div>

        {/* News Input Component */}
        <NewsInputForm
          onSubmit={handleSubmit}
          onClear={handleClear}
          isLoading={isLoading}
        />

        {/* Dismissible Error Alert Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="w-full max-w-3xl mt-5 bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl px-4 py-3.5 flex items-start gap-3 shadow-xs"
          >
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex-1 text-sm leading-relaxed">{errorMessage}</div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Dismiss error message"
              className="p-1 rounded-lg text-rose-500 hover:text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Credibility Verdict, Confidence Score, Word Highlighting & Feedback */}
        {prediction && (
          <div className="w-full flex flex-col items-center gap-6 mt-6">
            <PredictionResultCard
              result={prediction.result}
              sourceUrl={prediction.sourceUrl}
            />
            <HighlightedArticleView
              text={prediction.result.text}
              highlights={prediction.result.highlights}
              verdict={prediction.result.verdict}
            />
            <FeedbackWidget
              predictedVerdict={prediction.result.verdict}
              onSubmitFeedback={handleFeedbackSubmit}
              resetKey={prediction.id}
            />
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        Fake News Detection System &bull; Frontend Client
      </footer>
    </div>
  )
}

export default App
