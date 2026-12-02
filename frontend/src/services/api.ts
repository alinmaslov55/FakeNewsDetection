import type {
  FeedbackRequest,
  HealthResponse,
  PredictionRequest,
  PredictionResponse,
} from '../types'

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000'
const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '')

const HEALTH_TIMEOUT_MS = 5000
const PREDICT_TIMEOUT_MS = 20000
const FEEDBACK_TIMEOUT_MS = 10000

export class ApiError extends Error {
  status?: number
  detail?: unknown

  constructor(message: string, status?: number, detail?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

function formatFastApiDetail(detail: unknown): string | null {
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim()
  }

  if (Array.isArray(detail)) {
    const messages = detail
      .map((entry) => {
        if (entry && typeof entry === 'object' && 'msg' in entry) {
          return String((entry as { msg: unknown }).msg)
        }
        return typeof entry === 'string' ? entry : null
      })
      .filter((msg): msg is string => Boolean(msg && msg.trim()))

    if (messages.length > 0) {
      return messages.join(' ')
    }
  }

  return null
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  const detail =
    payload && typeof payload === 'object' && 'detail' in payload
      ? (payload as { detail: unknown }).detail
      : undefined

  const parsedDetail = formatFastApiDetail(detail)
  const fallback =
    response.status >= 500
      ? `Server error (${response.status}). Please try again in a moment.`
      : `Request failed (${response.status}${response.statusText ? `: ${response.statusText}` : ''}).`

  return new ApiError(parsedDetail ?? fallback, response.status, detail)
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController()
  let timedOut = false

  const onExternalAbort = () => {
    controller.abort()
  }

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort()
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }

  const timeoutId = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    })
  } catch (err) {
    if (timedOut) {
      throw new ApiError(
        'The request timed out while waiting for the backend server. Please try again.'
      )
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    throw new ApiError(
      'Unable to reach the backend server. Please ensure the FastAPI service is running.'
    )
  } finally {
    clearTimeout(timeoutId)
    externalSignal?.removeEventListener('abort', onExternalAbort)
  }
}

export async function checkHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/health`,
    { method: 'GET' },
    HEALTH_TIMEOUT_MS,
    signal
  )

  if (!response.ok) {
    throw await parseErrorResponse(response)
  }

  return (await response.json()) as HealthResponse
}

export async function analyzeNews(
  payload: PredictionRequest,
  signal?: AbortSignal
): Promise<PredictionResponse> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/predict`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    PREDICT_TIMEOUT_MS,
    signal
  )

  if (!response.ok) {
    throw await parseErrorResponse(response)
  }

  return (await response.json()) as PredictionResponse
}

export async function submitFeedback(
  payload: FeedbackRequest,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/feedback`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    FEEDBACK_TIMEOUT_MS,
    signal
  )

  if (!response.ok) {
    throw await parseErrorResponse(response)
  }
}
