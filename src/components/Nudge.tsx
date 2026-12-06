import { useEffect, useState } from 'react'
import type { GatePayload } from '@shared/types'
import { api } from '../lib/api'
import { categoryLabel, firstName } from '../lib/format'

/**
 * The low-cost half of the gate.
 *
 * `guard` means "this might be legitimate" — worth one glance, not worth
 * stealing focus from what the user is doing. The card sits in the corner,
 * never activates the app, and turns into a delay if ignored.
 */
export function Nudge({ mock }: { mock?: GatePayload }) {
  const [payload, setPayload] = useState<GatePayload | null>(mock ?? null)
  const [left, setLeft] = useState(mock?.autoDismissSec ?? 8)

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

  const respond = (action: 'delay' | 'allow') => {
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

  if (!payload) return <div className="nudge-body" />

  const ratio = payload.autoDismissSec > 0 ? left / payload.autoDismissSec : 0

  return (
    <div className="nudge-body">
      <div className="nudge-panel">
        <div className="nudge-top">
          <span className="app-icon small">{firstName(payload.app)}</span>
          <div className="nudge-who">
            <span className="nudge-app">{payload.app}</span>
            <span className="nudge-cat">
              {categoryLabel(payload.category)} · 第 {payload.attempt} 次
            </span>
          </div>
          <span className="nudge-count">{left}s 后延迟</span>
        </div>

        <div className="nudge-foot">
          <span className="nudge-question">这符合你现在的意图吗？</span>
          <button className="nudge-btn primary" onClick={() => respond('delay')}>
            稍后再说
          </button>
          <button className="nudge-btn" onClick={() => respond('allow')}>
            看 5 分钟
          </button>
        </div>

        <div className="nudge-bar">
          <div className="nudge-bar-fill" style={{ width: `${ratio * 100}%` }} />
        </div>
      </div>
    </div>
  )
}
