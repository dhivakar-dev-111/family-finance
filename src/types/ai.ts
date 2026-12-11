import type { PaymentMode, StoredTransactionType } from './finance'

export type ProtocolMode = 'mcp' | 'utcp'

export interface DiscoveryMetrics {
  protocol: ProtocolMode
  durationMs: number
  toolCount: number
  estimatedSchemaTokens: number
}

export interface ToolCallTrace {
  protocol: ProtocolMode
  toolName: string
  args: Record<string, unknown>
  durationMs: number
  wireFormat: 'json-rpc-2.0' | 'http-rest'
  status: 'created' | 'duplicate_skipped' | 'dry_run_valid' | 'ok' | 'error'
  requestPreview: unknown
  responsePreview: unknown
  isError: boolean
}

export interface ProtocolTelemetry {
  protocol: ProtocolMode
  dryRun: boolean
  discovery: DiscoveryMetrics
  toolCalls: ToolCallTrace[]
  totalToolDurationMs: number
}

export interface AskRequest {
  message: string
  selectedMonth: string
  protocol: ProtocolMode
  dryRun: boolean
}

export interface AskResponse {
  reply: string
  generatedAt: string
  telemetry?: ProtocolTelemetry
}

export interface EmailSyncRequest {
  message: string
  protocol: ProtocolMode
  dryRun: boolean
}

export interface AiChatResponse {
  reply: string
  generatedAt?: string
  telemetry?: ProtocolTelemetry
}

export interface ParseExpenseRequest {
  text: string
  protocol: ProtocolMode
  dryRun: boolean
}

export interface ExpenseDraft {
  amountPaise: number
  type: StoredTransactionType
  categoryId: string
  paymentMode: PaymentMode
  txnDate: string
  monthKey: string
  confidence: number
  clarificationNote?: string | null
}

export interface ApiError {
  timestamp: string
  status: number
  error: string
  message: string
}

export interface GmailStatus {
  connected: boolean
  status: 'connected' | 'reauth_required' | 'disconnected'
  gmailEmail: string | null
  lastSyncedAt: string | null
  mockMode: boolean
}

export interface UserChatMessage {
  id: string
  role: 'user'
  content: string
}

export interface AssistantReplyMessage {
  id: string
  role: 'assistant-reply'
  content: string
  generatedAt: string
  telemetry?: ProtocolTelemetry
}

export interface ExpenseDraftMessage {
  id: string
  role: 'expense-draft'
  draft: ExpenseDraft
  sourceText: string
}

export interface ErrorChatMessage {
  id: string
  role: 'error'
  content: string
}

export type ChatMessage =
  | UserChatMessage
  | AssistantReplyMessage
  | ExpenseDraftMessage
  | ErrorChatMessage
