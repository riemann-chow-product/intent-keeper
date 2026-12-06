import { useEffect, useRef, useState } from 'react'
import type { AppState, GatePolicy } from '@shared/types'
import {
  DEFAULT_SESSION_MINUTES,
  MAX_SESSION_MINUTES,
  MIN_SESSION_MINUTES,
  clampMinutes,
  durationLabel
} from '@shared/duration'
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
  const [minutes, setMinutes] = useState(DEFAULT_SESSION_MINUTES)
  const [manualDuration, setManualDuration] = useState(false)
  // While the custom field has focus we keep the raw text so a half-typed "4"
  // does not immediately collapse to the floor.
  const [draft, setDraft] = useState<string | null>(null)
  const [customOpen, setCustomOpen] = useState(false)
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

  const intentMinutes = parseMinutes(intent)

  useEffect(() => {
    if (intentMinutes && !manualDuration) setMinutes(clampMinutes(intentMinutes))
  }, [intentMinutes, manualDuration])

  const rawDraft = draft === null || draft.trim() === '' ? null : Number(draft)
  const typedMinutes = rawDraft !== null && Number.isFinite(rawDraft) && rawDraft > 0 ? rawDraft : null
  const draftTooShort = customOpen && typedMinutes !== null && typedMinutes < MIN_SESSION_MINUTES
  const draftTooLong = customOpen && typedMinutes !== null && typedMinutes > MAX_SESSION_MINUTES

  // Single source of truth for the length that will actually be used: whatever
  // is typed wins, clamped into the allowed range.
  const planned = customOpen && typedMinutes !== null ? clampMinutes(typedMinutes) : minutes

  const commitDraft = () => {
    if (draft === null) return
    const value = Number(draft)
    setMinutes(Number.isFinite(value) && value > 0 ? clampMinutes(value) : minutes)
    setManualDuration(true)
    setDraft(null)
  }

  useEffect(() => {
    let alive = true
    if (!intent.trim()) {
      setPolicy(null)
      return () => {
        alive = false
      }
    }
    const handle = setTimeout(() => {
      void api.previewPolicy(intent.trim(), planned).then((next) => {
        if (alive) setPolicy(next)
      })
    }, 220)
    return () => {
      alive = false
      clearTimeout(handle)
    }
  }, [intent, planned])

  const start = async () => {
    if (!intent.trim() || starting) return
    setStarting(true)
    try {
      const next = await api.startSession(intent.trim(), planned)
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
            className={`chip-btn ${!customOpen && minutes === value ? 'active' : ''}`}
            onClick={() => {
              setMinutes(value)
              setManualDuration(true)
              setCustomOpen(false)
              setDraft(null)
            }}
          >
            {value} 分钟
          </button>
        ))}

        {customOpen ? (
          <label
            className={`chip-btn custom-open ${draftTooShort || draftTooLong ? 'error' : ''}`}
            title={`${MIN_SESSION_MINUTES}–${MAX_SESSION_MINUTES} 分钟`}
          >
            <input
              autoFocus
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={draft ?? ''}
              placeholder={String(MIN_SESSION_MINUTES)}
              aria-label="自定义守门时长（分钟）"
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => {
                const raw = event.target.value.replace(/[^\d]/g, '')
                setDraft(raw)
                const value = Number(raw)
                if (raw !== '' && value >= MIN_SESSION_MINUTES && value <= MAX_SESSION_MINUTES) {
                  setMinutes(value)
                  setManualDuration(true)
                }
              }}
              onBlur={commitDraft}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commitDraft()
                  event.currentTarget.blur()
                }
                if (event.key === 'Escape') {
                  setDraft(null)
                  setCustomOpen(false)
                }
              }}
            />
            <span>分钟</span>
          </label>
        ) : (
          <button
            className={`chip-btn custom-btn ${!DURATIONS.includes(minutes) ? 'active' : ''}`}
            title={`${MIN_SESSION_MINUTES}–${MAX_SESSION_MINUTES} 分钟，可自行填写`}
            onClick={() => {
              setDraft(String(minutes))
              setCustomOpen(true)
            }}
          >
            自定义
          </button>
        )}

        <span className={`duration-hint ${draftTooShort || draftTooLong ? 'warn' : ''}`}>
          {draftTooShort
            ? `守门最短 ${MIN_SESSION_MINUTES} 分钟`
            : draftTooLong
              ? `守门最长 ${MAX_SESSION_MINUTES} 分钟`
              : manualDuration
                ? `已手动指定 ${durationLabel(planned)}`
                : intentMinutes && intentMinutes < MIN_SESSION_MINUTES
                  ? `意图里写的是 ${intentMinutes} 分钟，最短按 ${MIN_SESSION_MINUTES} 分钟起算`
                  : intentMinutes && intentMinutes > MAX_SESSION_MINUTES
                    ? `意图里写的是 ${durationLabel(intentMinutes)}，最长按 ${durationLabel(MAX_SESSION_MINUTES)} 算`
                    : intentMinutes
                      ? '时长来自你写的意图'
                      : `默认 ${DEFAULT_SESSION_MINUTES} 分钟`}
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
