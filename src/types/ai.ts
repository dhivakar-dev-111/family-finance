import type { PaymentMode, StoredTransactionType } from './finance'

export interface AskRequest {
  message: string
  selectedMonth: string
}

export interface AskResponse {
  reply: string
  generatedAt: string
}

export interface ParseExpenseRequest {
  text: string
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
