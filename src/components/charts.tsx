import type { TimelineSegment } from '@shared/types'
import { CATEGORY_COLOR, hhmm } from '../lib/format'

export function Donut({
  value,
  score,
  size = 168,
  stroke = 9
}: {
  value: number
  score: number
  size?: number
  stroke?: number
}) {
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const color = score >= 75 ? '#6ee7b7' : score >= 55 ? '#f0b36a' : '#f07178'
  const offset = circumference * (1 - Math.max(0, Math.min(1, value)))
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <defs>
        <linearGradient id="donut-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.95" />
          <stop offset="100%" stopColor={color} stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="rgba(255,255,255,0.055)"
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="url(#donut-grad)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.4,0,0.2,1)' }}
      />
    </svg>
  )
}

export function TimelineStrip({ segments }: { segments: TimelineSegment[] }) {
  if (segments.length === 0) {
    return (
      <div className="timeline" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>这段守门没有记录到应用切换</span>
      </div>
    )
  }
  return (
    <div className="timeline">
      {segments.map((segment, index) => {
        const ms = segment.end - segment.start
        const color = segment.inIntent ? CATEGORY_COLOR[segment.category] : 'rgba(240,113,120,0.82)'
        return (
          <div
            key={`${segment.start}-${index}`}
            className="tl-seg"
            title={`${hhmm(segment.start)} · ${segment.app} · ${Math.max(1, Math.round(ms / 60000))} 分钟${
              segment.inIntent ? '' : '（意图外）'
            }`}
            style={{ flexGrow: Math.max(1, ms), background: color }}
          />
        )
      })}
    </div>
  )
}
