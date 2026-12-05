import { useEffect, useState } from 'react'
import type { GatePayload, GateResponse } from '@shared/types'
import { api } from '../lib/api'
import { categoryLabel, clock, firstName } from '../lib/format'

export function Gate({ mock }: { mock?: GatePayload }) {
  const [payload, setPayload] = useState<GatePayload | null>(mock ?? null)
  const [left, setLeft] = useState(mock?.autoDismissSec ?? 20)

  useEffect(() => {
    if (mock) return
    const offShow = api.onGate((next) => {
      setPayload(next)
      setLeft(next.autoDismissSec)
    })
    const offClose = api.onGateClose(() => setPayload(null))
    return () => {
      offShow()
      offClose()
    }
  }, [mock])

  const respond = (action: GateResponse['action']) => {
    if (!payload) return
    api.respondGate({ action })
    setPayload(null)
  }

  useEffect(() => {
    if (!payload) return
    const timer = setInterval(() => {
      setLeft((value) => {
        if (value <= 1) {
          clearInterval(timer)
          api.respondGate({ action: 'delay' })
          setPayload(null)
          return 0
        }
        return value - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [payload])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!payload) return
      if (event.key === '1') respond('delay')
      if (event.key === '2') respond('allow')
      if (event.key === '3') respond('whitelist')
      if (event.key === 'Escape') respond('delay')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!payload) return <div className="gate-body" />

  const ratio = payload.autoDismissSec > 0 ? left / payload.autoDismissSec : 0

  return (
    <div className="gate-body">
      <div className="gate-panel">
        <div className="gate-top">
          <span className={`badge ${payload.severity === 'block' ? 'rose' : 'amber'}`}>
            意图守门 · 第 {payload.attempt} 次
          </span>
          <span>{payload.archetypeLabel}</span>
          <span className="gate-remaining">本次还剩 {clock(payload.remainingMs)}</span>
        </div>

        <div className="gate-app-row">
          <div className="app-icon">{firstName(payload.app)}</div>
          <div>
            <div className="gate-app-name">{payload.app}</div>
            <div className="gate-app-cat">{categoryLabel(payload.category)}</div>
          </div>
        </div>

        <h2 className="gate-question">{payload.prompt}</h2>

        <div className="gate-intent">
          <b>你声明的意图</b>
          {payload.intent}
        </div>

        <div className="gate-actions">
          <button className="gate-btn primary" onClick={() => respond('delay')}>
            延迟到结束后 <span className="k">1</span>
          </button>
          <button className="gate-btn secondary" onClick={() => respond('allow')}>
            只放 5 分钟 <span className="k">2</span>
          </button>
          <button className="gate-btn secondary" onClick={() => respond('whitelist')}>
            本次白名单 <span className="k">3</span>
          </button>
        </div>

        <div className="gate-timer-bar">
          <div className="gate-timer-fill" style={{ width: `${ratio * 100}%` }} />
        </div>
        <div className="gate-foot">
          <span className="pulse" style={{ background: 'var(--amber)', boxShadow: 'none' }} />
          {left} 秒后自动延迟 · 延迟不会封死入口，只是把决定挪到守门结束之后
        </div>
      </div>
    </div>
  )
}
