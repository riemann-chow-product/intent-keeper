import { useState } from 'react'
import type { AppState, Report, SessionEndReason } from '@shared/types'
import { api } from '../lib/api'
import { categoryLabel, clock, firstName, human, hhmm, pct } from '../lib/format'

interface Props {
  state: AppState
  onEnd: (report: Report, state: AppState) => void
}

const ACTION_COPY = {
  allow: { label: '放行', dot: 'mint' },
  guard: { label: '先问', dot: 'amber' },
  block: { label: '延迟', dot: 'rose' }
} as const

export function ActiveSession({ state, onEnd }: Props) {
  const [ending, setEnding] = useState(false)
  const session = state.session
  const live = state.live
  if (!session || !live) return null

  const setPaused = async (minutes: number | null) => {
    const next = minutes === null ? await api.resumeSession() : await api.pauseSession(minutes)
    // The controller broadcasts too, but updating immediately keeps the click
    // responsive when the IPC round trip is slow.
    void next
  }

  const progress = Math.min(1, live.elapsedMs / session.plannedMs)
  const accounted = live.inIntentMs + live.outIntentMs
  const consistency = accounted > 0 ? live.inIntentMs / accounted : 0

  const end = async (reason: SessionEndReason) => {
    setEnding(true)
    try {
      const result = await api.endSession(reason)
      onEnd(result.report, result.state)
    } finally {
      setEnding(false)
    }
  }

  return (
    <div className="content fade-in">
      <div className="active-head">
        <div>
          <div className={`live-dot ${live.paused ? 'paused' : ''}`}>
            <span className="pulse" />
            {live.paused ? '已暂停' : '守门中'} · {session.policy.archetypeLabel}
          </div>
          <h1 className="active-intent">{session.intent}</h1>
        </div>
        <div style={{ display: 'flex', gap: 8, paddingTop: 4 }}>
          <button className="btn-ghost" onClick={() => void end('completed')} disabled={ending}>
            提前完成
          </button>
          <button className="btn-ghost danger" onClick={() => void end('manual')} disabled={ending}>
            结束守门
          </button>
        </div>
      </div>

      <div className="timer-block">
        <div className={`timer num ${live.paused ? 'paused' : ''}`}>{clock(live.remainingMs)}</div>
        <div className="timer-caption">
          {live.paused ? '暂停中 · 计时已停' : '剩余时间'}
          <br />
          计划 {human(session.plannedMs)} · 已过 {human(live.elapsedMs)}
          {live.pausedMs > 0 ? ` · 暂停 ${human(live.pausedMs)}` : ''}
        </div>
        <div className="pause-actions">
          {live.paused ? (
            <button className="btn-ghost tiny resume" onClick={() => void setPaused(null)}>
              恢复守门
            </button>
          ) : (
            <>
              <button className="btn-ghost tiny" onClick={() => void setPaused(10)}>
                暂停 10 分钟
              </button>
              <button className="btn-ghost tiny" onClick={() => void setPaused(30)}>
                暂停 30 分钟
              </button>
            </>
          )}
        </div>
      </div>

      {live.quiet ? (
        <div className="quiet-banner">
          <span className="dot blue" />
          检测到会议应用 · 守门静音。这一段不弹窗、不抢焦点，但切换仍会被记录。
        </div>
      ) : null}

      {live.paused ? (
        <div className="pause-banner">
          <span className="dot amber" />
          这段暂停不计入守门：不会弹窗，也不会被算成意图外。
          {live.pausedUntil ? ` ${hhmm(live.pausedUntil)} 自动恢复。` : ''}
        </div>
      ) : null}

      <div className="progress">
        <div className="progress-fill" style={{ width: `${progress * 100}%` }} />
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-value num">{live.switches}</div>
          <div className="stat-label">上下文切换</div>
        </div>
        <div className="stat">
          <div className="stat-value num" style={{ color: 'var(--amber)' }}>
            {live.gateShown}
          </div>
          <div className="stat-label">守门触发 · 延迟 {session.delayed} 次</div>
        </div>
        <div className="stat">
          <div className="stat-value num" style={{ color: 'var(--mint)' }}>
            {accounted > 0 ? pct(consistency) : '—'}
          </div>
          <div className="stat-label">意图一致性</div>
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <div className="card-head">
            <span className="card-title">实时切换流</span>
            <span className="badge">最近 6 次</span>
          </div>
          <div className="feed">
            {live.recent.length === 0 ? (
              <div className="empty-feed">
                还没有发生切换。
                <br />
                一旦你离开当前应用，这里会记录它是否符合声明的意图。
              </div>
            ) : (
              live.recent.map((item, index) => (
                <div className="feed-row" key={`${item.at}-${index}`}>
                  <span className="feed-time">{hhmm(item.at)}</span>
                  <span className="feed-app">{item.app}</span>
                  <span className="badge" style={{ fontSize: 10 }}>
                    {categoryLabel(item.category)}
                  </span>
                  <span className={`feed-state ${item.inIntent ? 'in' : 'out'}`}>
                    {item.inIntent ? '意图内' : '意图外 · 已确认'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-head">
              <span className="card-title">当前前台</span>
              <span className="badge mint">监测中</span>
            </div>
            <div className="front-app">
              <div className="app-icon" style={{ width: 32, height: 32, borderRadius: 9, fontSize: 13 }}>
                {firstName(live.frontApp?.name ?? '—')}
              </div>
              <div>
                <div style={{ fontWeight: 550 }}>{live.frontApp?.name ?? '等待应用'}</div>
                <div className="cat">{live.frontApp ? categoryLabel(live.frontApp.category) : '—'}</div>
              </div>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-3)', lineHeight: 1.6 }}>
              守门窗口只在前台切到意图外应用时出现，延迟后会自动把你送回原来的窗口。
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <span className="card-title">本次守门范围</span>
            </div>
            <div>
              {session.policy.rules.map((rule) => {
                const copy = ACTION_COPY[rule.action]
                return (
                  <div className="mini-rule" key={rule.category}>
                    <span className={`dot ${copy.dot}`} />
                    <span>{categoryLabel(rule.category)}</span>
                    <span className="app-list">{rule.apps.slice(0, 2).join('、') || copy.label}</span>
                    <span style={{ fontSize: 10.5, color: 'var(--text-3)', width: 28, textAlign: 'right' }}>
                      {copy.label}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
