import type { ReactNode } from 'react'
import type { AppState } from '@shared/types'
import { clock } from '../lib/format'

export type View = 'cockpit' | 'report' | 'ledger' | 'settings'

interface Props {
  view: View
  onChange: (view: View) => void
  state: AppState | null
}

const NAV: Array<{ id: View; label: string; icon: ReactNode }> = [
  {
    id: 'cockpit',
    label: '守门台',
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="2.6" y="2.6" width="10.8" height="10.8" rx="3.2" />
        <path d="M8 2.6v10.8" strokeLinecap="round" />
      </svg>
    )
  },
  {
    id: 'report',
    label: '切换报告',
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M3 13V7.5M8 13V3M13 13v-3.5" strokeLinecap="round" />
      </svg>
    )
  },
  {
    id: 'ledger',
    label: '注意力账本',
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="2.4" y="2.4" width="11.2" height="11.2" rx="3" />
        <path d="M5.6 10.4V8.2M8 10.4V5.6M10.4 10.4V7" strokeLinecap="round" />
      </svg>
    )
  },
  {
    id: 'settings',
    label: '设置',
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M2.6 5.2h10.8M2.6 10.8h10.8" strokeLinecap="round" />
        <circle cx="6.2" cy="5.2" r="1.7" />
        <circle cx="10" cy="10.8" r="1.7" />
      </svg>
    )
  }
]

export function Sidebar({ view, onChange, state }: Props) {
  const active = state?.session
  const monitorOn = state?.monitor.active
  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="brand">
          <div className="brand-mark">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#6ee7b7" strokeWidth="1.7">
              <rect x="2.6" y="2.6" width="10.8" height="10.8" rx="3.4" />
              <path d="M8 2.8v10.4" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <div className="brand-name">Intent Keeper</div>
            <div className="brand-sub">意图守门员</div>
          </div>
        </div>
      </div>

      <nav className="nav">
        {NAV.map((item) => (
          <button
            key={item.id}
            className={`nav-item ${view === item.id ? 'active' : ''}`}
            onClick={() => onChange(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.id === 'cockpit' && active && state?.live ? (
              <span className="nav-badge mono">{clock(state.live.remainingMs)}</span>
            ) : null}
          </button>
        ))}
      </nav>

      <div className="sidebar-foot">
        <div className="monitor-pill">
          <span className={`pulse ${monitorOn ? '' : 'off'}`} />
          {monitorOn ? (
            <span>
              监测中 · <b>{state?.monitor.frontApp ?? '等待前台应用'}</b>
            </span>
          ) : (
            <span>监测已暂停</span>
          )}
        </div>
        <div className="monitor-pill" style={{ borderColor: 'transparent', background: 'none', padding: '0 10px' }}>
          <span style={{ fontSize: 10.5, letterSpacing: '0.06em' }}>v0.1.0 · MVP · 本地运行</span>
        </div>
      </div>
    </aside>
  )
}
