import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  formatAiopsEvent,
  sendChatMessage,
  streamAiops,
  streamChatMessage,
  uploadMarkdownFile,
  type ChatMessage,
  type StreamToolCallData,
} from '../api/chat'
import {
  createEmptyConversation,
  loadActiveConversationId,
  loadConversations,
  saveActiveConversationId,
  saveConversations,
  titleFromMessages,
  type Conversation,
} from '../api/sessions'
import { createTraceEvent, pushTraceEvent, type TraceEvent } from '../api/trace'
import AgentTraceDrawer from '../components/AgentTraceDrawer'
import {
  IconNewChat,
  IconPlus,
  IconSend,
  IconSidebar,
  IconTrace,
  IconTrash,
} from '../components/Icons'

type ChatMode = 'quick' | 'stream'

function initConversations(): { list: Conversation[]; activeId: string } {
  const stored = loadConversations()
  const activeStored = loadActiveConversationId()

  if (stored.length === 0) {
    const first = createEmptyConversation()
    return { list: [first], activeId: first.id }
  }

  if (activeStored && stored.some((item) => item.id === activeStored)) {
    return { list: stored, activeId: activeStored }
  }

  return { list: stored, activeId: stored[0].id }
}

export default function QuickChat() {
  const initial = useMemo(() => initConversations(), [])
  const [conversations, setConversations] = useState<Conversation[]>(initial.list)
  const [activeId, setActiveId] = useState(initial.activeId)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [chatMode, setChatMode] = useState<ChatMode>('quick')
  const [uploading, setUploading] = useState(false)
  const [uploadNotice, setUploadNotice] = useState<string | null>(null)
  const [aiopsRunning, setAiopsRunning] = useState(false)
  const [traceOpen, setTraceOpen] = useState(false)
  const [traceEvents, setTraceEvents] = useState<TraceEvent[]>([])
  const listRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const activeIdRef = useRef(activeId)

  const uiLocked = loading || uploading || aiopsRunning

  const appendTrace = useCallback(
    (partial: Omit<TraceEvent, 'id' | 'ts'> & { ts?: number }) => {
      setTraceEvents((prev) => pushTraceEvent(prev, createTraceEvent(partial)))
    },
    [],
  )

  const activeConversation = conversations.find((item) => item.id === activeId)
  const messages = activeConversation?.messages ?? []

  useEffect(() => {
    activeIdRef.current = activeId
  }, [activeId])

  useEffect(() => {
    saveConversations(conversations)
  }, [conversations])

  useEffect(() => {
    saveActiveConversationId(activeId)
  }, [activeId])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, loading, aiopsRunning])

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = '24px'
    const nextHeight = Math.max(24, Math.min(textarea.scrollHeight, 200))
    textarea.style.height = `${nextHeight}px`
  }, [input])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    appendTrace({
      category: 'session',
      level: 'info',
      title: '会话激活',
      detail: 'LangGraph MemorySaver 以 thread_id 隔离多轮上下文',
      meta: { thread_id: activeId },
    })
  }, [activeId, appendTrace])

  useEffect(() => {
    if (!uploadNotice) return
    const timer = window.setTimeout(() => setUploadNotice(null), 4000)
    return () => window.clearTimeout(timer)
  }, [uploadNotice])

  function patchActiveConversation(
    conversationId: string,
    updater: (conversation: Conversation) => Conversation,
  ) {
    setConversations((prev) =>
      prev.map((item) => (item.id === conversationId ? updater(item) : item)),
    )
  }

  function setActiveMessages(
    conversationId: string,
    nextMessages: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[]),
  ) {
    patchActiveConversation(conversationId, (conversation) => {
      const messagesNext =
        typeof nextMessages === 'function'
          ? nextMessages(conversation.messages)
          : nextMessages
      return {
        ...conversation,
        messages: messagesNext,
        title: titleFromMessages(messagesNext),
        updatedAt: Date.now(),
      }
    })
  }

  function updateAssistantMessage(
    conversationId: string,
    assistantId: string,
    updater: (message: ChatMessage) => ChatMessage,
  ) {
    setActiveMessages(conversationId, (prev) =>
      prev.map((message) =>
        message.id === assistantId ? updater(message) : message,
      ),
    )
  }

  async function handleQuickSend(question: string, conversationId: string) {
    appendTrace({
      category: 'chat',
      level: 'info',
      title: '快速对话请求',
      detail: question.slice(0, 120),
      meta: { mode: 'quick', thread_id: conversationId, endpoint: '/api/chat' },
    })
    appendTrace({
      category: 'rag',
      level: 'info',
      title: 'RAG 链路触发（服务端）',
      detail: '文档切分 → Embedding → Milvus 检索 → Agent 组织回答',
      meta: { top_k: 3, chunk_size: 800, chunk_overlap: 100 },
    })

    const result = await sendChatMessage(question, conversationId)

    if (result.code !== 200 || !result.data.success) {
      appendTrace({
        category: 'chat',
        level: 'error',
        title: '快速对话失败',
        detail: result.data.errorMessage || result.message || '对话失败',
      })
      throw new Error(result.data.errorMessage || result.message || '对话失败')
    }

    appendTrace({
      category: 'chat',
      level: 'success',
      title: '快速对话完成',
      detail: `回复长度 ${result.data.answer?.length ?? 0} 字符`,
      meta: { thread_id: conversationId },
    })

    const assistantMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: result.data.answer || '（无回复内容）',
      timestamp: Date.now(),
    }
    setActiveMessages(conversationId, (prev) => [...prev, assistantMessage])
  }

  async function handleStreamSend(question: string, conversationId: string) {
    appendTrace({
      category: 'stream',
      level: 'info',
      title: '开启 SSE 流式对话',
      detail: question.slice(0, 120),
      meta: { endpoint: '/api/chat_stream', thread_id: conversationId },
    })

    const assistantId = crypto.randomUUID()
    const assistantMessage: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      streaming: true,
    }

    setActiveMessages(conversationId, (prev) => [...prev, assistantMessage])

    const controller = new AbortController()
    abortRef.current = controller
    let gotContent = false

    await streamChatMessage(
      question,
      conversationId,
      (event) => {
        if (event.type === 'content' && typeof event.data === 'string') {
          if (!gotContent) {
            gotContent = true
            appendTrace({
              category: 'stream',
              level: 'info',
              title: '开始接收 content 分片',
              meta: { type: 'content' },
            })
          }
          updateAssistantMessage(conversationId, assistantId, (message) => ({
            ...message,
            content: message.content + event.data,
            toolHint: undefined,
          }))
          return
        }

        if (event.type === 'tool_call' && event.data) {
          const toolData = event.data as StreamToolCallData
          const toolName = toolData.tool ?? '工具'
          const statusText =
            toolData.status === 'start' ? `正在调用 ${toolName}...` : `${toolName} 已完成`
          appendTrace({
            category: 'tool',
            level: toolData.status === 'end' ? 'success' : 'info',
            title: `工具调用：${toolName}`,
            detail: toolData.status === 'start' ? '开始执行（MCP/本地工具）' : '调用结束',
            meta: {
              status: toolData.status ?? 'unknown',
              thread_id: conversationId,
            },
          })
          updateAssistantMessage(conversationId, assistantId, (message) => ({
            ...message,
            toolHint: statusText,
          }))
          return
        }

        if (event.type === 'search_results') {
          appendTrace({
            category: 'rag',
            level: 'success',
            title: '检索结果回传',
            detail: '向量检索命中文档片段',
            meta: { type: 'search_results' },
          })
          return
        }

        if (event.type === 'done' && event.data) {
          const doneData = event.data as { answer?: string }
          appendTrace({
            category: 'stream',
            level: 'success',
            title: 'SSE done 事件',
            detail: '流式对话收尾',
          })
          if (doneData.answer) {
            updateAssistantMessage(conversationId, assistantId, (message) => ({
              ...message,
              content: doneData.answer ?? message.content,
              streaming: false,
              toolHint: undefined,
            }))
          }
        }

        if (event.type === 'error') {
          appendTrace({
            category: 'stream',
            level: 'error',
            title: 'SSE error',
            detail: String(event.data ?? '未知错误'),
          })
        }
      },
      controller.signal,
    )

    updateAssistantMessage(conversationId, assistantId, (message) => ({
      ...message,
      streaming: false,
      toolHint: undefined,
      content: message.content || '（无回复内容）',
    }))
  }

  async function handleSend() {
    const question = input.trim()
    if (!question || uiLocked) return

    const conversationId = activeId
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: question,
      timestamp: Date.now(),
    }

    setActiveMessages(conversationId, (prev) => [...prev, userMessage])
    setInput('')
    setLoading(true)
    setError(null)

    try {
      if (chatMode === 'quick') {
        await handleQuickSend(question, conversationId)
      } else {
        await handleStreamSend(question, conversationId)
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return
      }
      const message = err instanceof Error ? err.message : '未知错误'
      setError(message)
    } finally {
      abortRef.current = null
      setLoading(false)
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void handleSend()
    }
  }

  function handleNewSession() {
    if (uiLocked) return
    if (loading) {
      abortRef.current?.abort()
      setLoading(false)
    }

    const current = conversations.find((item) => item.id === activeId)
    // 当前已是空对话时，不再重复创建
    if (current && current.messages.length === 0) {
      setError(null)
      setInput('')
      return
    }

    const next = createEmptyConversation()
    setConversations((prev) => [next, ...prev])
    setActiveId(next.id)
    setError(null)
    setInput('')
    appendTrace({
      category: 'session',
      level: 'success',
      title: '创建新会话',
      detail: '切换新的 thread_id，历史会话保留在侧栏',
      meta: { thread_id: next.id },
    })
  }

  function handleSelectConversation(id: string) {
    if (uiLocked) return
    if (id === activeId) return
    if (loading) {
      abortRef.current?.abort()
      setLoading(false)
    }
    setActiveId(id)
    setError(null)
    setInput('')
    appendTrace({
      category: 'session',
      level: 'info',
      title: '切换历史会话',
      meta: { thread_id: id },
    })
  }

  function handleDeleteConversation(id: string, event: React.MouseEvent) {
    event.stopPropagation()
    if (uiLocked) return
    if (loading && id === activeId) {
      abortRef.current?.abort()
      setLoading(false)
    }

    setConversations((prev) => {
      const nextList = prev.filter((item) => item.id !== id)
      if (nextList.length === 0) {
        const empty = createEmptyConversation()
        setActiveId(empty.id)
        return [empty]
      }

      if (id === activeIdRef.current) {
        setActiveId(nextList[0].id)
      }
      return nextList
    })
    setError(null)
    setInput('')
  }

  function handleModeChange(mode: ChatMode) {
    if (uiLocked || mode === chatMode) return
    setChatMode(mode)
    setError(null)
  }

  async function handleAiops() {
    if (uiLocked) return

    const conversationId = activeId
    const assistantId = crypto.randomUUID()
    const startMessage: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '🛠️ 开始 AIOps 智能诊断...\n',
      timestamp: Date.now(),
      streaming: true,
    }

    setActiveMessages(conversationId, (prev) => [...prev, startMessage])
    setAiopsRunning(true)
    setError(null)
    setTraceOpen(true)
    appendTrace({
      category: 'aiops',
      level: 'info',
      title: '启动 AIOps Plan-Execute-Replan',
      detail: '告警/日志/指标排查闭环开始',
      meta: { endpoint: '/api/aiops', thread_id: conversationId },
    })

    const controller = new AbortController()
    abortRef.current = controller

    try {
      await streamAiops(
        conversationId,
        (event) => {
          const chunk = formatAiopsEvent(event)
          if (chunk) {
            updateAssistantMessage(conversationId, assistantId, (message) => ({
              ...message,
              content: `${message.content}${message.content.endsWith('\n') ? '' : '\n'}${chunk}\n`,
            }))
          }

          const level =
            event.type === 'error'
              ? 'error'
              : event.type === 'complete' || event.type === 'report'
                ? 'success'
                : event.type === 'replan' || event.type === 'status'
                  ? 'warn'
                  : 'info'

          appendTrace({
            category: 'aiops',
            level,
            title: `AIOps · ${event.type}`,
            detail: event.message || chunk.slice(0, 160),
            meta: {
              stage: event.stage ?? '-',
              ...(event.current_step ? { current_step: event.current_step } : {}),
            },
          })
        },
        controller.signal,
      )

      updateAssistantMessage(conversationId, assistantId, (message) => ({
        ...message,
        streaming: false,
        content: message.content.trim() || 'AIOps 诊断已完成',
      }))
      appendTrace({
        category: 'aiops',
        level: 'success',
        title: 'AIOps 诊断完成',
        detail: '报告已生成，前端解锁',
      })
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return
      }
      const message = err instanceof Error ? err.message : 'AIOps 诊断失败'
      setError(message)
      appendTrace({
        category: 'aiops',
        level: 'error',
        title: 'AIOps 异常结束',
        detail: message,
      })
      updateAssistantMessage(conversationId, assistantId, (item) => ({
        ...item,
        streaming: false,
        content: `${item.content}\n❌ ${message}`.trim(),
      }))
    } finally {
      abortRef.current = null
      setAiopsRunning(false)
    }
  }

  function handleUploadClick() {
    if (uiLocked) return
    fileInputRef.current?.click()
  }

  async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setUploading(true)
    setError(null)
    setUploadNotice(null)
    appendTrace({
      category: 'upload',
      level: 'info',
      title: '开始上传知识库文档',
      detail: file.name,
      meta: { size: file.size, endpoint: '/api/upload' },
    })

    try {
      const result = await uploadMarkdownFile(file)
      if (result.code !== 200) {
        throw new Error(result.message || '上传失败')
      }
      setUploadNotice(`已上传并索引：${result.data.filename}`)
      appendTrace({
        category: 'rag',
        level: 'success',
        title: '上传并完成向量索引',
        detail: result.data.filename,
        meta: {
          file_path: result.data.file_path,
          size: result.data.size,
          top_k: 3,
          chunk_size: 800,
        },
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : '上传失败'
      setError(message)
      appendTrace({
        category: 'upload',
        level: 'error',
        title: '上传失败',
        detail: message,
      })
    } finally {
      setUploading(false)
    }
  }

  const hasMessages = messages.length > 0 || loading || aiopsRunning
  const showTypingPlaceholder =
    loading && chatMode === 'quick' && !messages.some((message) => message.streaming)

  const historyList = conversations.filter(
    (item) => item.messages.length > 0 || item.id === activeId,
  )

  return (
    <div className={`gpt-layout ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
      <aside className="sidebar">
        <div className="sidebar-top">
          <button type="button" className="brand-btn" onClick={handleNewSession}>
            <span className="brand-logo" />
            <span className="brand-text">SuperBiz</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="收起侧边栏"
            onClick={() => setSidebarOpen(false)}
          >
            <IconSidebar />
          </button>
        </div>

        <div className="sidebar-actions">
          <button
            type="button"
            className="nav-item"
            onClick={handleNewSession}
            disabled={uiLocked}
          >
            <IconNewChat />
            <span>新对话</span>
          </button>
        </div>

        <div className="history-section">
          <div className="history-label">历史对话</div>
          <div className="history-list">
            {historyList.length === 0 && (
              <div className="history-empty">暂无历史对话</div>
            )}
            {historyList.map((item) => (
              <div
                key={item.id}
                className={`history-item ${item.id === activeId ? 'active' : ''} ${uiLocked ? 'disabled' : ''}`}
                onClick={() => handleSelectConversation(item.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    handleSelectConversation(item.id)
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <span className="history-title" title={item.title}>
                  {item.title}
                </span>
                <button
                  type="button"
                  className="history-delete"
                  aria-label={`删除对话 ${item.title}`}
                  title="删除对话"
                  onClick={(event) => handleDeleteConversation(item.id, event)}
                >
                  <IconTrash />
                </button>
              </div>
            ))}
          </div>
        </div>
      </aside>

      <div className="main-panel">
        <header className="top-bar">
          <div className="top-bar-left">
            {!sidebarOpen && (
              <button
                type="button"
                className="icon-btn"
                aria-label="展开侧边栏"
                onClick={() => setSidebarOpen(true)}
              >
                <IconSidebar />
              </button>
            )}
            <div className="model-title">SuperBiz Agent</div>
          </div>
          <div className="top-bar-right">
            <button
              type="button"
              className="btn-trace"
              onClick={() => setTraceOpen(true)}
              title="打开 Agent Trace"
            >
              <IconTrace />
              <span>Trace</span>
              {traceEvents.length > 0 && (
                <em className="trace-count">{Math.min(traceEvents.length, 99)}</em>
              )}
            </button>
            <button
              type="button"
              className="btn-aiops"
              onClick={() => void handleAiops()}
              disabled={uiLocked}
            >
              {aiopsRunning ? '诊断中...' : 'AIOps'}
            </button>
          </div>
        </header>

        {aiopsRunning && (
          <div className="aiops-banner">AIOps 诊断进行中，请稍候，完成前界面暂时不可操作</div>
        )}

        <div className="chat-scroll" ref={listRef}>
          <div className={`chat-content ${hasMessages ? 'has-messages' : 'is-empty'}`}>
            {!hasMessages && (
              <div className="welcome-screen">
                <h2>有什么可以帮忙的</h2>
              </div>
            )}

            {messages.map((message) =>
              message.role === 'user' ? (
                <div key={message.id} className="message-row message-row-user">
                  <div className="user-bubble">{message.content}</div>
                </div>
              ) : (
                <div key={message.id} className="message-row message-row-assistant">
                  <div className="assistant-label">SuperBiz</div>
                  <div className="assistant-card">
                    {message.toolHint && (
                      <div className="tool-hint">{message.toolHint}</div>
                    )}
                    <div className={`assistant-content ${message.streaming && !message.content ? 'typing' : ''}`}>
                      {message.streaming && !message.content ? (
                        <>
                          <span />
                          <span />
                          <span />
                        </>
                      ) : (
                        message.content
                      )}
                    </div>
                  </div>
                </div>
              ),
            )}

            {showTypingPlaceholder && (
              <div className="message-row message-row-assistant">
                <div className="assistant-label">SuperBiz</div>
                <div className="assistant-card">
                  <div className="assistant-content typing">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {error && <div className="error-toast">{error}</div>}
        {uploadNotice && <div className="success-toast">{uploadNotice}</div>}

        <div className="composer-area">
          <div className="composer-toolbar">
            <div className="mode-switch" role="tablist" aria-label="对话模式">
              <button
                type="button"
                role="tab"
                aria-selected={chatMode === 'quick'}
                className={`mode-switch-btn ${chatMode === 'quick' ? 'active' : ''}`}
                onClick={() => handleModeChange('quick')}
                disabled={uiLocked}
              >
                快速对话
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={chatMode === 'stream'}
                className={`mode-switch-btn ${chatMode === 'stream' ? 'active' : ''}`}
                onClick={() => handleModeChange('stream')}
                disabled={uiLocked}
              >
                流式对话
              </button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.txt,text/markdown,text/plain"
            className="hidden-file-input"
            onChange={(event) => void handleFileSelected(event)}
          />

          <div className="composer-box">
            <button
              type="button"
              className="composer-plus"
              onClick={handleUploadClick}
              disabled={uiLocked}
              aria-label="上传 Markdown 文件"
              title="上传 .md 文件到知识库"
            >
              <IconPlus />
            </button>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                aiopsRunning
                  ? 'AIOps 诊断中，请稍候...'
                  : uploading
                    ? '正在上传文件...'
                    : '询问任何问题'
              }
              rows={1}
              disabled={uiLocked}
            />
            <button
              type="button"
              className="composer-send"
              onClick={() => void handleSend()}
              disabled={uiLocked || !input.trim()}
              aria-label="发送"
            >
              <IconSend />
            </button>
          </div>
          <p className="composer-hint">
            {aiopsRunning
              ? 'AIOps 诊断进行中，完成后可继续使用'
              : uploading
                ? '正在上传并建立向量索引...'
                : chatMode === 'quick'
                  ? '快速对话：等待完整回复后一次性展示'
                  : '流式对话：实时接收 SSE 推送内容'}
          </p>
        </div>
      </div>

      <AgentTraceDrawer
        open={traceOpen}
        onClose={() => setTraceOpen(false)}
        events={traceEvents}
        onClear={() => setTraceEvents([])}
        sessionId={activeId}
      />
    </div>
  )
}
