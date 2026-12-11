import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ProtocolTelemetry } from '../types/ai'
import { ProtocolTelemetryCard } from './ProtocolTelemetryCard'

const telemetry: ProtocolTelemetry = {
  protocol: 'mcp',
  dryRun: true,
  discovery: {
    protocol: 'mcp',
    durationMs: 42,
    toolCount: 5,
    estimatedSchemaTokens: 1400,
  },
  toolCalls: [
    {
      protocol: 'mcp',
      toolName: 'fetch_transaction_emails',
      args: {},
      durationMs: 35,
      wireFormat: 'json-rpc-2.0',
      status: 'created',
      requestPreview: { jsonrpc: '2.0', method: 'tools/call' },
      responsePreview: { result: { emails: 3 } },
      isError: false,
    },
    {
      protocol: 'mcp',
      toolName: 'add_expense',
      args: {},
      durationMs: 64,
      wireFormat: 'http-rest',
      status: 'dry_run_valid',
      requestPreview: { url: 'https://example.com/api', method: 'POST' },
      responsePreview: { valid: true },
      isError: false,
    },
    {
      protocol: 'mcp',
      toolName: 'duplicate',
      args: {},
      durationMs: 5,
      wireFormat: 'http-rest',
      status: 'duplicate_skipped',
      requestPreview: null,
      responsePreview: null,
      isError: false,
    },
    {
      protocol: 'mcp',
      toolName: 'ok',
      args: {},
      durationMs: 3,
      wireFormat: 'http-rest',
      status: 'ok',
      requestPreview: null,
      responsePreview: null,
      isError: false,
    },
    {
      protocol: 'mcp',
      toolName: 'failed',
      args: {},
      durationMs: 2,
      wireFormat: 'http-rest',
      status: 'error',
      requestPreview: null,
      responsePreview: null,
      isError: true,
    },
  ],
  totalToolDurationMs: 99,
}

describe('ProtocolTelemetryCard', () => {
  it('renders summary metrics and expandable wire payloads with status badges', () => {
    render(<ProtocolTelemetryCard telemetry={telemetry} />)

    expect(screen.getByText('MCP')).toBeInTheDocument()
    expect(screen.getByText('Dry Run')).toBeInTheDocument()
    expect(screen.getByText('Discovery: 42ms')).toBeInTheDocument()
    expect(screen.getByText('Calls: 5 (99ms)')).toBeInTheDocument()
    expect(screen.getByText('~1400 schema tokens')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Expand protocol telemetry' }))

    expect(screen.getByText('JSON-RPC 2.0')).toBeInTheDocument()
    expect(screen.getAllByText('Direct HTTP')).toHaveLength(4)
    expect(screen.getByText('Created')).toBeInTheDocument()
    expect(screen.getByText('Dry run valid')).toBeInTheDocument()
    expect(screen.getByText('Duplicate skipped')).toBeInTheDocument()
    expect(screen.getByText('OK')).toBeInTheDocument()
    expect(screen.getByText('Error')).toBeInTheDocument()

    const inspectButtons = screen.getAllByRole('button', { name: 'Inspect Wire Payload' })
    fireEvent.click(inspectButtons[0])
    expect(screen.getByText(/"method": "tools\/call"/)).toBeInTheDocument()
    fireEvent.click(inspectButtons[1])
    expect(screen.getByText(/"url": "https:\/\/example\.com\/api"/)).toBeInTheDocument()
  })
})
