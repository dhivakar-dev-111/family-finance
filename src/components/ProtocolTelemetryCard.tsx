import { useState } from 'react'
import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react'
import type {
  ProtocolMode,
  ProtocolTelemetry,
  ToolCallTrace,
} from '../types/ai'

interface TelemetryComparison {
  protocol: ProtocolMode
  discoveryDeltaMs: number
  totalDeltaMs: number
}

interface ProtocolTelemetryCardProps {
  telemetry: ProtocolTelemetry
  comparison?: TelemetryComparison
}

const statusLabels: Record<ToolCallTrace['status'], string> = {
  created: 'Created',
  duplicate_skipped: 'Duplicate skipped',
  dry_run_valid: 'Dry run valid',
  ok: 'OK',
  error: 'Error',
}

const statusClasses: Record<ToolCallTrace['status'], string> = {
  created: 'bg-emerald-100 text-emerald-800',
  duplicate_skipped: 'bg-slate-100 text-slate-600',
  dry_run_valid: 'bg-amber-100 text-amber-800',
  ok: 'bg-emerald-100 text-emerald-800',
  error: 'bg-rose-100 text-rose-800',
}

function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? 'undefined'
}

function formatDelta(value: number): string {
  return `${value >= 0 ? '+' : ''}${value}ms`
}

function WirePayload({
  label,
  value,
  copyKey,
  copiedBlock,
  onCopy,
}: {
  label: string
  value: unknown
  copyKey: string
  copiedBlock: string | null
  onCopy: (key: string, value: unknown) => void
}) {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <button
          type="button"
          onClick={() => onCopy(copyKey, value)}
          className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
          aria-label={`Copy ${label.toLowerCase()} JSON`}
        >
          {copiedBlock === copyKey ? <Check aria-hidden="true" size={12} /> : <Copy aria-hidden="true" size={12} />}
          {copiedBlock === copyKey ? 'Copied' : 'Copy JSON'}
        </button>
      </div>
      <pre className="max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 text-[10px] leading-relaxed text-slate-100">
        {formatJson(value)}
      </pre>
    </div>
  )
}

function ToolCall({ call, index }: { call: ToolCallTrace; index: number }) {
  const [expanded, setExpanded] = useState(false)
  const [copiedBlock, setCopiedBlock] = useState<string | null>(null)
  const [copyError, setCopyError] = useState<string | null>(null)

  async function copyJson(key: string, value: unknown) {
    setCopyError(null)
    if (!navigator.clipboard) {
      setCopyError('Clipboard access is unavailable.')
      return
    }
    try {
      await navigator.clipboard.writeText(formatJson(value))
      setCopiedBlock(key)
      window.setTimeout(() => setCopiedBlock(null), 1500)
    } catch {
      setCopyError('Could not copy JSON.')
    }
  }

  const requestKey = `request-${index}`
  const responseKey = `response-${index}`

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 break-all text-xs font-semibold text-slate-800">{call.toolName}</p>
        <span className="rounded-full bg-sky-50 px-2 py-1 text-[10px] font-semibold text-sky-700">
          {call.wireFormat === 'json-rpc-2.0' ? 'JSON-RPC 2.0' : 'Direct HTTP'}
        </span>
        <span className="text-[10px] tabular-nums text-slate-500">{call.durationMs}ms</span>
        <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${statusClasses[call.status]}`}>
          {statusLabels[call.status]}
        </span>
      </div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((current) => !current)}
        className="mt-2 inline-flex min-h-8 items-center gap-1 rounded-md text-[10px] font-semibold text-blue-700 hover:bg-blue-50"
      >
        {expanded ? <ChevronUp aria-hidden="true" size={13} /> : <ChevronDown aria-hidden="true" size={13} />}
        Inspect Wire Payload
      </button>
      {expanded && (
        <div className="mt-2 space-y-3">
          <WirePayload
            label="Request preview"
            value={call.requestPreview}
            copyKey={requestKey}
            copiedBlock={copiedBlock}
            onCopy={(key, value) => void copyJson(key, value)}
          />
          <WirePayload
            label="Response preview"
            value={call.responsePreview}
            copyKey={responseKey}
            copiedBlock={copiedBlock}
            onCopy={(key, value) => void copyJson(key, value)}
          />
          {copyError && <p role="alert" className="text-[10px] text-rose-700">{copyError}</p>}
        </div>
      )}
    </li>
  )
}

export function ProtocolTelemetryCard({ telemetry, comparison }: ProtocolTelemetryCardProps) {
  const [expanded, setExpanded] = useState(false)
  const protocolLabel = telemetry.protocol.toUpperCase()

  return (
    <section
      aria-label="Protocol telemetry"
      className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={expanded ? 'Collapse protocol telemetry' : 'Expand protocol telemetry'}
        onClick={() => setExpanded((current) => !current)}
        className="w-full px-3 py-2 text-left hover:bg-slate-100"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${
            telemetry.protocol === 'mcp'
              ? 'bg-blue-100 text-blue-800'
              : 'bg-violet-100 text-violet-800'
          }`}>
            {protocolLabel}
          </span>
          {telemetry.dryRun && (
            <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-semibold text-amber-800">
              Dry Run
            </span>
          )}
          <span className="text-[10px] tabular-nums text-slate-600">
            Discovery: {telemetry.discovery.durationMs}ms
          </span>
          <span aria-hidden="true" className="text-slate-300">•</span>
          <span className="text-[10px] tabular-nums text-slate-600">
            Calls: {telemetry.toolCalls.length} ({telemetry.totalToolDurationMs}ms)
          </span>
          <span aria-hidden="true" className="text-slate-300">•</span>
          <span className="text-[10px] tabular-nums text-slate-600">
            ~{telemetry.discovery.estimatedSchemaTokens} schema tokens
          </span>
          <span className="ml-auto text-slate-500">
            {expanded ? <ChevronUp aria-hidden="true" size={15} /> : <ChevronDown aria-hidden="true" size={15} />}
          </span>
        </div>
        {comparison && (
          <p className="mt-1.5 inline-flex rounded-full bg-white px-2 py-1 text-[10px] font-medium text-slate-500">
            Discovery: {formatDelta(comparison.discoveryDeltaMs)} vs {comparison.protocol.toUpperCase()}
            {' • '}
            Total: {formatDelta(comparison.totalDeltaMs)} vs {comparison.protocol.toUpperCase()}
          </p>
        )}
      </button>

      {expanded && (
        <div className="border-t border-slate-200 p-3">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-white p-3 text-[10px] text-slate-600">
            <p><span className="font-semibold text-slate-800">Protocol:</span> {protocolLabel}</p>
            <p><span className="font-semibold text-slate-800">Tools:</span> {telemetry.discovery.toolCount}</p>
            <p><span className="font-semibold text-slate-800">Discovery:</span> {telemetry.discovery.durationMs}ms</p>
            <p><span className="font-semibold text-slate-800">Schema:</span> ~{telemetry.discovery.estimatedSchemaTokens} tokens</p>
          </div>
          <ul className="mt-3 space-y-2">
            {telemetry.toolCalls.map((call, index) => (
              <ToolCall key={`${call.toolName}-${index}`} call={call} index={index} />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
