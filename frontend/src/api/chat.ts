export interface ChatRequest {
  Id: string
  Question: string
}

export interface ChatResponseData {
  success: boolean
  answer: string | null
  errorMessage: string | null
}

export interface ChatResponse {
  code: number
  message: string
  data: ChatResponseData
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  streaming?: boolean
  toolHint?: string
}

export type StreamEventType =
  | 'content'
  | 'done'
  | 'error'
  | 'tool_call'
  | 'debug'
  | 'search_results'

export interface StreamDoneData {
  answer?: string
  tool_calls?: unknown[]
}

export interface StreamToolCallData {
  tool?: string
  status?: 'start' | 'end'
  input?: Record<string, unknown>
}

export interface StreamEvent {
  type: StreamEventType
  data?: unknown
  node?: string
  message_type?: string
}

const API_BASE =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || 'http://localhost:9900/api'

export function getSessionId(): string {
  const key = 'chat-session-id'
  let sessionId = sessionStorage.getItem(key)
  if (!sessionId) {
    sessionId = `session-${crypto.randomUUID()}`
    sessionStorage.setItem(key, sessionId)
  }
  return sessionId
}

export function resetSessionId(): string {
  const key = 'chat-session-id'
  const sessionId = `session-${crypto.randomUUID()}`
  sessionStorage.setItem(key, sessionId)
  return sessionId
}

export interface UploadResponseData {
  filename: string
  file_path: string
  size: number
}

export interface UploadResponse {
  code: number
  message: string
  data: UploadResponseData
}

export async function sendChatMessage(
  question: string,
  sessionId: string,
): Promise<ChatResponse> {
  const response = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      Id: sessionId,
      Question: question,
    } satisfies ChatRequest),
  })

  if (!response.ok) {
    throw new Error(`请求失败: HTTP ${response.status}`)
  }

  return response.json() as Promise<ChatResponse>
}

export async function uploadMarkdownFile(file: File): Promise<UploadResponse> {
  const name = file.name.toLowerCase()
  if (!name.endsWith('.md') && !name.endsWith('.txt')) {
    throw new Error('仅支持上传 .md 或 .txt 文件')
  }

  const maxSize = 10 * 1024 * 1024
  if (file.size > maxSize) {
    throw new Error('文件大小超过限制（最大 10MB）')
  }

  const formData = new FormData()
  formData.append('file', file)

  const response = await fetch(`${API_BASE}/upload`, {
    method: 'POST',
    body: formData,
  })

  if (!response.ok) {
    let detail = `上传失败: HTTP ${response.status}`
    try {
      const payload = (await response.json()) as { detail?: string }
      if (payload.detail) detail = payload.detail
    } catch {
      // ignore parse error
    }
    throw new Error(detail)
  }

  return response.json() as Promise<UploadResponse>
}

function parseSseLine(
  line: string,
  currentEvent: string,
): { event: string; payload: StreamEvent | null } {
  if (line.startsWith('event:')) {
    return { event: line.slice(6).trim(), payload: null }
  }

  if (!line.startsWith('data:')) {
    return { event: currentEvent, payload: null }
  }

  const rawData = line.slice(5).trim()
  if (!rawData || rawData === '[DONE]') {
    return { event: currentEvent, payload: null }
  }

  try {
    const parsed = JSON.parse(rawData) as {
      type?: StreamEventType
      data?: unknown
      node?: string
      message_type?: string
    }

    if (!parsed.type) {
      return { event: currentEvent, payload: null }
    }

    return {
      event: currentEvent,
      payload: {
        type: parsed.type,
        data: parsed.data,
        node: parsed.node,
        message_type: parsed.message_type,
      },
    }
  } catch {
    return { event: currentEvent, payload: null }
  }
}

export async function streamChatMessage(
  question: string,
  sessionId: string,
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${API_BASE}/chat_stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({
      Id: sessionId,
      Question: question,
    } satisfies ChatRequest),
    signal,
  })

  if (!response.ok) {
    throw new Error(`请求失败: HTTP ${response.status}`)
  }

  if (!response.body) {
    throw new Error('响应体为空')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let currentEvent = 'message'

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    for (const rawLine of lines) {
      const line = rawLine.trimEnd()
      if (!line) continue

      const { event, payload } = parseSseLine(line, currentEvent)
      if (line.startsWith('event:')) {
        currentEvent = event
        continue
      }

      if (payload) {
        onEvent(payload)
        if (payload.type === 'error') {
          throw new Error(String(payload.data ?? '流式对话失败'))
        }
      }
    }
  }
}

export interface AIOpsEvent {
  type: string
  stage?: string
  message?: string
  plan?: string[]
  current_step?: string
  result_preview?: string
  remaining_steps?: number
  report?: string
  target_alert?: Record<string, unknown>
  evidence?: Record<string, unknown>
  diagnosis?: Record<string, unknown>
  response?: string
  data?: unknown
}

export function formatAiopsEvent(event: AIOpsEvent): string {
  switch (event.type) {
    case 'status':
      return `⏳ ${event.message ?? '状态更新'}`
    case 'plan': {
      const steps = (event.plan ?? []).map((step, index) => `${index + 1}. ${step}`).join('\n')
      return `📋 ${event.message ?? '诊断计划已制定'}${steps ? `\n${steps}` : ''}`
    }
    case 'step_complete':
      return `✅ ${event.message ?? '步骤完成'}${
        event.current_step ? `\n当前步骤：${event.current_step}` : ''
      }${event.result_preview ? `\n结果预览：${event.result_preview}` : ''}`
    case 'report':
      return `🎯 ${event.message ?? '诊断报告'}\n\n${event.report ?? ''}`
    case 'complete':
      return `✔️ ${event.message ?? '诊断流程完成'}${
        event.response ? `\n\n${event.response}` : ''
      }`
    case 'error':
      return `❌ ${event.message ?? String(event.data ?? '诊断失败')}`
    default:
      return event.message ? `ℹ️ ${event.message}` : ''
  }
}

export async function streamAiops(
  sessionId: string,
  onEvent: (event: AIOpsEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${API_BASE}/aiops`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({
      session_id: sessionId,
    }),
    signal,
  })

  if (!response.ok) {
    throw new Error(`请求失败: HTTP ${response.status}`)
  }

  if (!response.body) {
    throw new Error('响应体为空')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    for (const rawLine of lines) {
      const line = rawLine.trimEnd()
      if (!line || line.startsWith('event:') || line.startsWith('id:')) continue
      if (!line.startsWith('data:')) continue

      const rawData = line.slice(5).trim()
      if (!rawData || rawData === '[DONE]') continue

      try {
        const event = JSON.parse(rawData) as AIOpsEvent
        onEvent(event)
        if (event.type === 'error') {
          throw new Error(event.message || String(event.data ?? 'AIOps 诊断失败'))
        }
        if (event.type === 'complete') {
          return
        }
      } catch (err) {
        if (err instanceof SyntaxError) continue
        throw err
      }
    }
  }
}
