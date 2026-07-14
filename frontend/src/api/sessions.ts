import type { ChatMessage } from './chat'

export interface Conversation {
  id: string
  title: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
}

const STORAGE_KEY = 'superbiz-conversations'
const ACTIVE_KEY = 'superbiz-active-conversation'

export function createConversationId(): string {
  return `session-${crypto.randomUUID()}`
}

export function createEmptyConversation(id = createConversationId()): Conversation {
  const now = Date.now()
  return {
    id,
    title: '新对话',
    messages: [],
    createdAt: now,
    updatedAt: now,
  }
}

export function titleFromMessages(messages: ChatMessage[]): string {
  const firstUser = messages.find((message) => message.role === 'user')
  if (!firstUser?.content) return '新对话'
  const text = firstUser.content.trim().replace(/\s+/g, ' ')
  return text.length > 24 ? `${text.slice(0, 24)}...` : text
}

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Conversation[]
    if (!Array.isArray(parsed)) return []
    return parsed.map((item) => ({
      ...item,
      messages: (item.messages ?? []).map((message) => ({
        ...message,
        streaming: false,
        toolHint: undefined,
      })),
    }))
  } catch {
    return []
  }
}

export function saveConversations(conversations: Conversation[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations))
}

export function loadActiveConversationId(): string | null {
  return localStorage.getItem(ACTIVE_KEY)
}

export function saveActiveConversationId(id: string): void {
  localStorage.setItem(ACTIVE_KEY, id)
}

export function removeActiveConversationId(): void {
  localStorage.removeItem(ACTIVE_KEY)
}
