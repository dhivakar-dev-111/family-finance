import { auth } from './firebase'
import type {
  ApiError,
  AiChatResponse,
  EmailSyncRequest,
  AskRequest,
  AskResponse,
  ExpenseDraft,
  GmailStatus,
  ParseExpenseRequest,
  ProtocolMode,
  ProtocolTelemetry,
  ToolCallTrace,
} from '../types/ai'
import type { PaymentMode } from '../types/finance'

const apiBaseUrl = (import.meta.env.VITE_AI_API_URL ?? '').trim().replace(/\/+$/, '')
const requestTimeoutMs = 60_000
const paymentModes: PaymentMode[] = ['UPI', 'CARD', 'CASH']
let activeWorkspaceId: string | null = null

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

export function setAiWorkspaceId(workspaceId: string | null): void {
  activeWorkspaceId = workspaceId
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPaymentMode(value: unknown): value is PaymentMode {
  return typeof value === 'string' && paymentModes.some((mode) => mode === value)
}

function isProtocolMode(value: unknown): value is ProtocolMode {
  return value === 'mcp' || value === 'utcp'
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isNonNegativeInteger(value: unknown): value is number {
  return isNonNegativeNumber(value) && Number.isSafeInteger(value)
}

function parseToolCallTrace(value: unknown): ToolCallTrace {
  if (
    !isRecord(value)
    || !isProtocolMode(value.protocol)
    || typeof value.toolName !== 'string'
    || !isRecord(value.args)
    || !isNonNegativeNumber(value.durationMs)
    || (value.wireFormat !== 'json-rpc-2.0' && value.wireFormat !== 'http-rest')
    || (value.status !== 'created'
      && value.status !== 'duplicate_skipped'
      && value.status !== 'dry_run_valid'
      && value.status !== 'ok'
      && value.status !== 'error')
    || !Object.hasOwn(value, 'requestPreview')
    || !Object.hasOwn(value, 'responsePreview')
    || typeof value.isError !== 'boolean'
  ) {
    throw new AiClientError('invalid-response', 'AI service returned invalid protocol telemetry.')
  }
  return {
    protocol: value.protocol,
    toolName: value.toolName,
    args: value.args,
    durationMs: value.durationMs,
    wireFormat: value.wireFormat,
    status: value.status,
    requestPreview: value.requestPreview,
    responsePreview: value.responsePreview,
    isError: value.isError,
  }
}

function parseProtocolTelemetry(value: unknown): ProtocolTelemetry {
  if (
    !isRecord(value)
    || !isProtocolMode(value.protocol)
    || typeof value.dryRun !== 'boolean'
    || !isRecord(value.discovery)
    || !isProtocolMode(value.discovery.protocol)
    || !isNonNegativeNumber(value.discovery.durationMs)
    || !isNonNegativeInteger(value.discovery.toolCount)
    || !isNonNegativeInteger(value.discovery.estimatedSchemaTokens)
    || !Array.isArray(value.toolCalls)
    || !isNonNegativeNumber(value.totalToolDurationMs)
  ) {
    throw new AiClientError('invalid-response', 'AI service returned invalid protocol telemetry.')
  }
  return {
    protocol: value.protocol,
    dryRun: value.dryRun,
    discovery: {
      protocol: value.discovery.protocol,
      durationMs: value.discovery.durationMs,
      toolCount: value.discovery.toolCount,
      estimatedSchemaTokens: value.discovery.estimatedSchemaTokens,
    },
    toolCalls: value.toolCalls.map(parseToolCallTrace),
    totalToolDurationMs: value.totalToolDurationMs,
  }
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

function parseGmailStatus(value: unknown): GmailStatus {
  if (
    !isRecord(value)
    || typeof value.connected !== 'boolean'
    || (value.status !== 'connected'
      && value.status !== 'reauth_required'
      && value.status !== 'disconnected')
    || (value.gmailEmail !== null && typeof value.gmailEmail !== 'string')
    || (value.lastSyncedAt !== null && typeof value.lastSyncedAt !== 'string')
    || typeof value.mockMode !== 'boolean'
  ) {
    throw new AiClientError('invalid-response', 'AI service returned an invalid Gmail status.')
  }
  return {
    connected: value.connected,
    status: value.status,
    gmailEmail: value.gmailEmail,
    lastSyncedAt: value.lastSyncedAt,
    mockMode: value.mockMode,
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

async function requestJson(
  method: 'GET' | 'POST',
  path: string,
  payload?: object,
  signal?: AbortSignal,
  workspaceId?: string,
): Promise<unknown> {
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
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
          ...(workspaceId ? { 'X-Workspace-Id': workspaceId } : {}),
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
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

async function postJson(path: string, payload: object, signal?: AbortSignal): Promise<unknown> {
  return requestJson('POST', path, payload, signal)
}

async function postJsonForWorkspace(
  path: string,
  payload: object,
): Promise<unknown> {
  if (!activeWorkspaceId) {
    throw new AiClientError('not-configured', 'Your workspace is still loading.')
  }
  return requestJson('POST', path, payload, undefined, activeWorkspaceId)
}

export async function askFinanceAi(
  message: string,
  selectedMonth: string,
  protocol: ProtocolMode,
  dryRun: boolean,
  signal?: AbortSignal,
): Promise<AskResponse> {
  const request: AskRequest = { message, selectedMonth, protocol, dryRun }
  const response = await postJson('/api/v1/chat/ask', request, signal)
  if (
    !isRecord(response)
    || typeof response.reply !== 'string'
    || typeof response.generatedAt !== 'string'
  ) {
    throw new AiClientError('invalid-response', 'AI service returned an invalid answer. Please try again.')
  }

  const telemetry = response.telemetry == null
    ? undefined
    : parseProtocolTelemetry(response.telemetry)
  return { reply: response.reply, generatedAt: response.generatedAt, telemetry }
}

export async function sendAiChat(
  message: string,
  protocol: ProtocolMode,
  dryRun: boolean,
  workspaceId: string,
  signal?: AbortSignal,
): Promise<AiChatResponse> {
  const trimmedMessage = message.trim()
  if (trimmedMessage.length === 0 || trimmedMessage.length > 4000) {
    throw new AiClientError(
      'request',
      'Email Sync message must be between 1 and 4000 characters.',
    )
  }
  const request: EmailSyncRequest = {
    message: trimmedMessage,
    protocol,
    dryRun,
  }
  const response = await requestJson(
    'POST',
    '/api/ai/email-sync',
    request,
    signal,
    workspaceId,
  )
  if (
    !isRecord(response)
    || typeof response.reply !== 'string'
    || (response.generatedAt !== undefined && typeof response.generatedAt !== 'string')
  ) {
    throw new AiClientError('invalid-response', 'AI service returned an invalid answer. Please try again.')
  }
  const telemetry = response.telemetry == null
    ? undefined
    : parseProtocolTelemetry(response.telemetry)
  return {
    reply: response.reply,
    generatedAt: response.generatedAt,
    telemetry,
  }
}

export async function parseExpenseText(
  text: string,
  protocol: ProtocolMode,
  dryRun: boolean,
  signal?: AbortSignal,
): Promise<ExpenseDraft> {
  const request: ParseExpenseRequest = { text, protocol, dryRun }
  return parseExpenseDraft(await postJson('/api/v1/chat/parse-expense', request, signal))
}

export async function getGmailStatus(): Promise<GmailStatus> {
  if (!activeWorkspaceId) {
    throw new AiClientError('not-configured', 'Your workspace is still loading.')
  }
  return parseGmailStatus(
    await requestJson('GET', '/api/auth/gmail/status', undefined, undefined, activeWorkspaceId),
  )
}

export async function connectGmail(returnTo: string): Promise<{ authUrl: string }> {
  const value = await postJsonForWorkspace('/api/auth/gmail/connect', { returnTo })
  if (!isRecord(value) || typeof value.authUrl !== 'string') {
    throw new AiClientError('invalid-response', 'AI service returned an invalid Gmail authorization URL.')
  }
  return { authUrl: value.authUrl }
}

export async function disconnectGmail(): Promise<{ disconnected: boolean }> {
  const value = await postJsonForWorkspace('/api/auth/gmail/disconnect', {})
  if (!isRecord(value) || value.disconnected !== true) {
    throw new AiClientError('invalid-response', 'AI service could not disconnect Gmail.')
  }
  return { disconnected: true }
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
