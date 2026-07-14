export type TraceCategory =
  | 'session'
  | 'chat'
  | 'rag'
  | 'tool'
  | 'stream'
  | 'upload'
  | 'aiops'
  | 'system'

export type TraceLevel = 'info' | 'success' | 'warn' | 'error'

export interface TraceEvent {
  id: string
  ts: number
  category: TraceCategory
  level: TraceLevel
  title: string
  detail?: string
  meta?: Record<string, string | number | boolean>
}

const MAX_EVENTS = 200

export function createTraceEvent(
  partial: Omit<TraceEvent, 'id' | 'ts'> & { ts?: number },
): TraceEvent {
  return {
    id: crypto.randomUUID(),
    ts: partial.ts ?? Date.now(),
    category: partial.category,
    level: partial.level,
    title: partial.title,
    detail: partial.detail,
    meta: partial.meta,
  }
}

export function pushTraceEvent(
  prev: TraceEvent[],
  event: TraceEvent,
): TraceEvent[] {
  return [event, ...prev].slice(0, MAX_EVENTS)
}

export function formatTraceTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}
