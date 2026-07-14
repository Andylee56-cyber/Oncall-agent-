import { formatTraceTime, type TraceEvent } from '../api/trace'

interface AgentTraceDrawerProps {
  open: boolean
  onClose: () => void
  events: TraceEvent[]
  onClear: () => void
  sessionId: string
}

const CATEGORY_LABEL: Record<string, string> = {
  session: 'Session',
  chat: 'Chat',
  rag: 'RAG',
  tool: 'Tool',
  stream: 'SSE',
  upload: 'Upload',
  aiops: 'AIOps',
  system: 'System',
}

export default function AgentTraceDrawer({
  open,
  onClose,
  events,
  onClear,
  sessionId,
}: AgentTraceDrawerProps) {
  return (
    <>
      <div
        className={`trace-overlay ${open ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden={!open}
      />
      <aside className={`trace-drawer ${open ? 'open' : ''}`} aria-hidden={!open}>
        <div className="trace-header">
          <div>
            <div className="trace-eyebrow">AGENT TRACE</div>
            <h2>链路可观测</h2>
            <p className="trace-session">thread_id / session：{sessionId}</p>
          </div>
          <div className="trace-header-actions">
            <button type="button" className="trace-action" onClick={onClear}>
              清空
            </button>
            <button type="button" className="trace-action" onClick={onClose}>
              关闭
            </button>
          </div>
        </div>

        <div className="trace-legend">
          <span>记录 RAG / Tool / SSE / AIOps 关键步骤</span>
          <span>用于调试与面试演示</span>
        </div>

        <div className="trace-list">
          {events.length === 0 && (
            <div className="trace-empty">
              暂无追踪事件。发送对话、上传文档或点击 AIOps 后会出现步骤记录。
            </div>
          )}
          {events.map((event) => (
            <article key={event.id} className={`trace-item level-${event.level}`}>
              <div className="trace-item-top">
                <span className={`trace-chip cat-${event.category}`}>
                  {CATEGORY_LABEL[event.category] ?? event.category}
                </span>
                <span className="trace-time">{formatTraceTime(event.ts)}</span>
              </div>
              <h3>{event.title}</h3>
              {event.detail && <p>{event.detail}</p>}
              {event.meta && Object.keys(event.meta).length > 0 && (
                <dl className="trace-meta">
                  {Object.entries(event.meta).map(([key, value]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{String(value)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </article>
          ))}
        </div>
      </aside>
    </>
  )
}
