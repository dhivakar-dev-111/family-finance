import { auth } from './firebase'
import type {
  ApiError,
  AskRequest,
  AskResponse,
  ExpenseDraft,
  ParseExpenseRequest,
} from '../types/ai'
import type { PaymentMode } from '../types/finance'

const apiBaseUrl = (import.meta.env.VITE_AI_API_URL ?? '').trim().replace(/\/+$/, '')
const requestTimeoutMs = 60_000
const paymentModes: PaymentMode[] = ['UPI', 'CARD', 'CASH']

type AiClientErrorKind =
  | 'offline'
  | 'unauthorized'
  | 'rate-limited'
  | 'unavailable'
  | 'timeout'
  | 'request'
  | 'invalid-response'
  | 'cancelled'
  | 'not-configured'

export class AiClientError extends Error {
  readonly kind: AiClientErrorKind

  constructor(
    kind: AiClientErrorKind,
    message: string,
  ) {
    super(message)
    this.kind = kind
    this.name = 'AiClientError'
  }
}

export const isAiClientConfigured = Boolean(apiBaseUrl)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPaymentMode(value: unknown): value is PaymentMode {
  return typeof value === 'string' && paymentModes.some((mode) => mode === value)
}

function isValidDate(value: string): boolean {
  if (!/^20[2-9]\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function parseExpenseDraft(value: unknown): ExpenseDraft {
  if (!isRecord(value)) {
    throw new AiClientError('invalid-response', 'AI service returned an invalid transaction draft.')
  }
  const {
    amountPaise,
    type,
    categoryId,
    paymentMode,
    txnDate,
    monthKey,
    confidence,
    clarificationNote,
  } = value
  if (
    typeof amountPaise !== 'number'
    || !Number.isSafeInteger(amountPaise)
    || amountPaise <= 0
    || (type !== 'EXPENSE' && type !== 'INCOME')
    || typeof categoryId !== 'string'
    || !isPaymentMode(paymentMode)
    || typeof txnDate !== 'string'
    || !isValidDate(txnDate)
    || typeof monthKey !== 'string'
    || monthKey !== txnDate.slice(0, 7)
    || typeof confidence !== 'number'
    || !Number.isFinite(confidence)
    || confidence < 0
    || confidence > 1
    || (clarificationNote !== undefined && clarificationNote !== null && typeof clarificationNote !== 'string')
  ) {
    throw new AiClientError('invalid-response', 'AI service returned an invalid transaction draft.')
  }
  return {
    amountPaise,
    type,
    categoryId,
    paymentMode,
    txnDate,
    monthKey,
    confidence,
    clarificationNote,
  }
}

function parseApiError(value: unknown): ApiError | null {
  if (
    !isRecord(value)
    || typeof value.timestamp !== 'string'
    || typeof value.status !== 'number'
    || typeof value.error !== 'string'
    || typeof value.message !== 'string'
  ) {
    return null
  }
  return {
    timestamp: value.timestamp,
    status: value.status,
    error: value.error,
    message: value.message,
  }
}

function getResponseError(status: number, apiError: ApiError | null): AiClientError {
  if (status === 401 || status === 403) {
    return new AiClientError('unauthorized', 'Session expired or unauthorized. Please sign in again.')
  }
  if (status === 429) {
    return new AiClientError('rate-limited', 'Too many requests — please wait a minute before asking again.')
  }
  if (status === 502 || status === 503 || status >= 500) {
    return new AiClientError('unavailable', 'AI service is temporarily unavailable. Please try again in a moment.')
  }
  return new AiClientError(
    'request',
    apiError?.message.trim().slice(0, 300) || 'AI service could not process this request. Please try again.',
  )
}

async function getIdToken(forceRefresh: boolean): Promise<string> {
  const user = auth.currentUser
  if (!user) {
    throw new AiClientError('unauthorized', 'Session expired or unauthorized. Please sign in again.')
  }
  try {
    return await user.getIdToken(forceRefresh)
  } catch {
    throw new AiClientError('unauthorized', 'Session expired or unauthorized. Please sign in again.')
  }
}

function getSafeTokenDiagnostics(token: string): {
  audience: string | null
  issuer: string | null
  expiresAt: string | null
  configuredProjectId: string | null
} {
  const tokenPayload = token.split('.')[1]
  if (!tokenPayload) {
    return {
      audience: null,
      issuer: null,
      expiresAt: null,
      configuredProjectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? null,
    }
  }

  try {
    const base64Payload = tokenPayload.replace(/-/g, '+').replace(/_/g, '/')
    const paddedPayload = base64Payload.padEnd(Math.ceil(base64Payload.length / 4) * 4, '=')
    const claims: unknown = JSON.parse(atob(paddedPayload))
    if (!isRecord(claims)) throw new TypeError('Invalid token claims.')
    const expiry = typeof claims.exp === 'number' ? new Date(claims.exp * 1000) : null
    return {
      audience: typeof claims.aud === 'string' ? claims.aud : null,
      issuer: typeof claims.iss === 'string' ? claims.iss : null,
      expiresAt: expiry && !Number.isNaN(expiry.getTime()) ? expiry.toISOString() : null,
      configuredProjectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? null,
    }
  } catch {
    return {
      audience: null,
      issuer: null,
      expiresAt: null,
      configuredProjectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? null,
    }
  }
}

async function logUnauthorizedResponse(
  path: string,
  response: Response,
  token: string,
): Promise<void> {
  const body = await response.clone().text().catch(() => '[response body unavailable]')
  console.error('[AI API] HTTP 401 response', {
    path,
    status: response.status,
    statusText: response.statusText,
    body,
    tokenDiagnostics: getSafeTokenDiagnostics(token),
  })
}

async function postJson(path: string, payload: object, signal?: AbortSignal): Promise<unknown> {
  if (!apiBaseUrl) {
    throw new AiClientError('not-configured', 'AI service is not configured.')
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new AiClientError(
      'offline',
      'AI assistant requires an internet connection. Manual logging still works offline.',
    )
  }

  const controller = new AbortController()
  let timedOut = false
  const timeoutId = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, requestTimeoutMs)
  const abortRequest = () => controller.abort()
  if (signal?.aborted) {
    controller.abort()
  } else {
    signal?.addEventListener('abort', abortRequest, { once: true })
  }

  try {
    let response: Response
    try {
      const send = async (token: string) => fetch(`${apiBaseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })
      const initialToken = await getIdToken(false)
      response = await send(initialToken)
      if (response.status === 401) {
        await logUnauthorizedResponse(path, response, initialToken)
        const refreshedToken = await getIdToken(true)
        response = await send(refreshedToken)
        if (response.status === 401) {
          await logUnauthorizedResponse(path, response, refreshedToken)
        }
      }
    } catch (requestError: unknown) {
      if (requestError instanceof AiClientError) throw requestError
      if (timedOut) {
        throw new AiClientError('timeout', 'AI service is taking too long to respond. Please try again.')
      }
      if (signal?.aborted) {
        throw new AiClientError('cancelled', 'AI request was cancelled.')
      }
      throw new AiClientError('unavailable', 'Could not reach AI service. Check your connection and try again.')
    }

    if (!response.ok) {
      let apiError: ApiError | null = null
      try {
        apiError = parseApiError(await response.json())
      } catch {
        apiError = null
      }
      throw getResponseError(response.status, apiError)
    }

    try {
      return await response.json()
    } catch {
      throw new AiClientError('invalid-response', 'AI service returned an invalid response. Please try again.')
    }
  } finally {
    window.clearTimeout(timeoutId)
    signal?.removeEventListener('abort', abortRequest)
  }
}

export async function askFinanceAi(
  message: string,
  selectedMonth: string,
  signal?: AbortSignal,
): Promise<AskResponse> {
  const request: AskRequest = { message, selectedMonth }
  const response = await postJson('/api/v1/chat/ask', request, signal)
  if (
    !isRecord(response)
    || typeof response.reply !== 'string'
    || typeof response.generatedAt !== 'string'
  ) {
    throw new AiClientError('invalid-response', 'AI service returned an invalid answer. Please try again.')
  }
  return { reply: response.reply, generatedAt: response.generatedAt }
}

export async function parseExpenseText(
  text: string,
  signal?: AbortSignal,
): Promise<ExpenseDraft> {
  const request: ParseExpenseRequest = { text }
  return parseExpenseDraft(await postJson('/api/v1/chat/parse-expense', request, signal))
}

export async function refreshAiWorkspace(): Promise<void> {
  if (!apiBaseUrl) return
  try {
    const token = await getIdToken(false)
    await fetch(`${apiBaseUrl}/api/v1/chat/refresh-workspace`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    })
  } catch {
    // Workspace changes should remain usable while the AI backend is offline or waking up.
  }
}
