import { useEffect, useRef, useState } from 'react'
import type { AppState, GatePolicy } from '@shared/types'
import { api } from '../lib/api'
import { dateShort, hhmm, human, parseMinutes, pct } from '../lib/format'
import { PolicyCard } from './PolicyCard'

interface Props {
  state: AppState
  initialIntent?: string
  onStarted: (state: AppState) => void
  onOpenReport: (sessionId: string) => void
}

const DURATIONS = [25, 45, 90, 120]
const EXAMPLES = ['写完方案初稿', '重构登录模块', '读两篇注意力论文']

export function Cockpit({ state, initialIntent = '', onStarted, onOpenReport }: Props) {
  const [intent, setIntent] = useState(initialIntent)
  const [minutes, setMinutes] = useState(90)
  const [manualDuration, setManualDuration] = useState(false)
  const [policy, setPolicy] = useState<GatePolicy | null>(null)
  const [focused, setFocused] = useState(false)
  const [starting, setStarting] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(40, el.scrollHeight)}px`
  }, [intent])

  useEffect(() => {
    const parsed = parseMinutes(intent)
    if (parsed && !manualDuration) setMinutes(parsed)
  }, [intent, manualDuration])

  useEffect(() => {
    let alive = true
    if (!intent.trim()) {
      setPolicy(null)
      return () => {
        alive = false
      }
    }
    const handle = setTimeout(() => {
      void api.previewPolicy(intent.trim(), minutes).then((next) => {
        if (alive) setPolicy(next)
      })
    }, 220)
    return () => {
      alive = false
      clearTimeout(handle)
    }
  }, [intent, minutes])

  const start = async () => {
    if (!intent.trim() || starting) return
    setStarting(true)
    try {
      const next = await api.startSession(intent.trim(), minutes)
      onStarted(next)
    } finally {
      setStarting(false)
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        void start()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="content fade-in">
      <div className="eyebrow">当前意图</div>

      <div className={`intent-wrap ${focused ? 'focused' : ''}`}>
        <div className="intent-prefix">先说清楚这一段要做什么，守门范围由这句话推导，而不是先排一堆任务</div>
        <textarea
          ref={inputRef}
          className="intent-input"
          rows={1}
          value={intent}
          spellCheck={false}
          placeholder="接下来 90 分钟，我要…"
          onChange={(event) => setIntent(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      </div>

      <div className="duration-row">
        {DURATIONS.map((value) => (
          <button
            key={value}
            className={`chip-btn ${minutes === value ? 'active' : ''}`}
            onClick={() => {
              setMinutes(value)
              setManualDuration(true)
            }}
          >
            {value} 分钟
          </button>
        ))}
        <span className="duration-hint">
          {manualDuration ? '已手动指定时长' : parseMinutes(intent) ? '时长来自你写的意图' : '默认 90 分钟'}
        </span>
      </div>

      {intent.trim() === '' ? (
        <div className="card policy" style={{ borderStyle: 'dashed', background: 'none', marginTop: 22 }}>
          <div className="card-label">守门策略</div>
          <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '12px 0 0', lineHeight: 1.7, maxWidth: 660 }}>
            写一句意图，守门策略会自动生成：哪些应用直接放行、哪些先问一句、哪些延迟到结束后。
            不做番茄钟，也不锁机——只判断此刻这件事是否符合你的意图。
          </p>
          <div className="chip-list" style={{ marginTop: 14 }}>
            {EXAMPLES.map((example) => (
              <button
                key={example}
                className="chip"
                onClick={() => {
                  setIntent(`接下来 90 分钟${example}`)
                  inputRef.current?.focus()
                }}
              >
                试试：{example}
              </button>
            ))}
          </div>
        </div>
      ) : policy ? (
        <PolicyCard policy={policy} />
      ) : (
        <div className="card policy" style={{ minHeight: 140 }} />
      )}

      <div className="start-row">
        <button className="btn-primary" disabled={!intent.trim() || starting} onClick={() => void start()}>
          {starting ? '生成策略中…' : '开始守门'}
          <span className="kbd">⌘ ↵</span>
        </button>
        <span style={{ fontSize: 11.5, color: 'var(--text-3)', lineHeight: 1.6 }}>
          守门期间不锁机
          <br />
          社交与视频类只做延迟确认
        </span>
      </div>

      <div className="today-line">
        <span>
          今日 <b>{state.today.sessions}</b> 段守门
        </span>
        <span className="today-sep" />
        <span>
          意图内 <b>{human(state.today.inIntentMs)}</b>
        </span>
        <span className="today-sep" />
        <span>
          一致性 <b>{state.today.consistency > 0 ? pct(state.today.consistency) : '—'}</b>
        </span>
        <span className="today-sep" />
        <span>
          监测 <b>{state.monitor.active ? '运行中' : '已暂停'}</b>
        </span>
      </div>

      {state.history.length > 0 ? (
        <>
          <div className="section-title">
            <h2>最近的守门</h2>
            <span>点一条查看切换报告</span>
          </div>
          <div>
            {state.history.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="history-row"
                onClick={() => onOpenReport(item.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') onOpenReport(item.id)
                }}
              >
                <span className="history-meta" style={{ width: 62 }}>
                  {hhmm(item.startedAt)}
                </span>
                <span className="history-intent">{item.intent}</span>
                <span className="badge">{item.archetypeLabel}</span>
                <span className="history-meta" style={{ width: 92, textAlign: 'right' }}>
                  {item.endedAt ? `一致性 ${pct(item.consistency)}` : '进行中'}
                </span>
                <span className="history-meta" style={{ width: 60, textAlign: 'right' }}>
                  {dateShort(item.startedAt)}
                </span>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
