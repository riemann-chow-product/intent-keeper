import type { Ledger } from '@shared/types'
import { categoryLabel, human, pct } from '../lib/format'

interface Props {
  ledger: Ledger
}

const KIND_LABEL = {
  invest: '主动投资',
  harvest: '被收割',
  recover: '恢复'
} as const

export function LedgerView({ ledger }: Props) {
  const maxDay = Math.max(1, ...ledger.days.map((day) => day.inIntentMs + day.outIntentMs))
  const maxHour = Math.max(1, ...ledger.hours.map((hour) => hour.outMs))
  const maxApp = Math.max(1, ...ledger.apps.map((app) => app.ms))
  const todayKey = ledger.days[ledger.days.length - 1]?.date

  return (
    <div className="content fade-in">
      <div className="eyebrow">注意力账本 · {ledger.weekLabel}</div>
      <h1 className="page-title">本周注意力预算</h1>
      <p className="page-sub">
        不是屏幕时间统计：哪些注意力是主动投资，哪些被收割，哪些真正用来恢复。
      </p>

      <div className="ledger-stats">
        <div className="stat">
          <div className="stat-value num">{human(ledger.totalMs)}</div>
          <div className="stat-label">守门总时长 · {ledger.sessions} 段</div>
        </div>
        <div className="stat">
          <div className="stat-value num" style={{ color: 'var(--mint)' }}>
            {human(ledger.inIntentMs)}
          </div>
          <div className="stat-label">主动投资</div>
        </div>
        <div className="stat">
          <div className="stat-value num" style={{ color: 'var(--rose)' }}>
            {human(ledger.outIntentMs)}
          </div>
          <div className="stat-label">被收割</div>
        </div>
        <div className="stat">
          <div className="stat-value num">{ledger.totalMs > 0 ? pct(ledger.consistency) : '—'}</div>
          <div className="stat-label">意图一致性</div>
        </div>
      </div>

      <div className="card week-chart" style={{ marginTop: 16 }}>
        <div className="card-head">
          <span className="card-title">每日注意力分配</span>
          <span className="badge">绿 = 投资 · 红 = 收割</span>
        </div>
        <div className="day-bars">
          {ledger.days.map((day) => {
            const total = day.inIntentMs + day.outIntentMs
            return (
              <div className="day-col" key={day.date}>
                <div
                  className="day-stack"
                  style={
                    total > 0
                      ? { height: `${Math.max(2, (total / maxDay) * 100)}%` }
                      : { height: 3, background: 'rgba(255,255,255,0.09)' }
                  }
                  title={`${day.label} · 投资 ${human(day.inIntentMs)} · 收割 ${human(day.outIntentMs)}`}
                >
                  {total > 0 ? (
                    <>
                      <div className="day-in" style={{ flexGrow: Math.max(0.5, day.inIntentMs) }} />
                      <div className="day-out" style={{ flexGrow: Math.max(0.01, day.outIntentMs) }} />
                    </>
                  ) : null}
                </div>
                <span className={`day-label ${day.date === todayKey ? 'today' : ''}`}>{day.label}</span>
              </div>
            )
          })}
        </div>
        <div className="tl-legend" style={{ marginTop: 14 }}>
          <span>共 {ledger.sessions} 段守门</span>
          <span>平均一致性 {ledger.totalMs > 0 ? pct(ledger.consistency) : '—'}</span>
        </div>
      </div>

      <div className="two-col" style={{ gridTemplateColumns: '1.35fr 1fr' }}>
        <div className="card">
          <div className="card-head">
            <span className="card-title">应用注意力分布</span>
            <span className="badge">近 7 天</span>
          </div>
          <table className="app-table">
            <thead>
              <tr>
                <th>应用</th>
                <th style={{ width: 92 }}>类别</th>
                <th style={{ width: 150 }}>投资 / 收割</th>
                <th style={{ width: 74, textAlign: 'right' }}>时长</th>
              </tr>
            </thead>
            <tbody>
              {ledger.apps.map((app) => {
                const invest = app.ms - app.outMs
                return (
                  <tr key={app.bundleId || app.app}>
                    <td style={{ fontWeight: 550 }}>
                      {app.app}
                      {app.ambiguous ? (
                        <span className="approx" title="浏览器时长无法区分站点">
                          ≈
                        </span>
                      ) : null}
                    </td>
                    <td style={{ color: 'var(--text-3)', fontSize: 11.5 }}>{categoryLabel(app.category)}</td>
                    <td>
                      <div className="split-bar" title={`投资 ${human(invest)} · 收割 ${human(app.outMs)}`}>
                        <div
                          className="split-in"
                          style={{ width: `${(invest / Math.max(1, app.ms)) * (app.ms / maxApp) * 100}%` }}
                        />
                        <div
                          className="split-out"
                          style={{ width: `${(app.outMs / Math.max(1, app.ms)) * (app.ms / maxApp) * 100}%` }}
                        />
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', color: 'var(--text-2)' }}>{human(app.ms)}</td>
                  </tr>
                )
              })}
              {ledger.apps.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ color: 'var(--text-3)', fontSize: 12 }}>
                    还没有数据。完成一段守门后，这里会按应用归因。
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
          <div className="hint-line">
            ≈ 表示浏览器时长：守门看不到标签页，无法区分查资料与刷视频，因此按「资料查阅」计入。
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-head">
              <span className="card-title">时段热力</span>
              <span className="badge rose">意图外时长</span>
            </div>
            <div className="hour-strip">
              {ledger.hours.map((hour) => {
                const ratio = hour.outMs / maxHour
                return (
                  <div
                    key={hour.hour}
                    className="hour-cell"
                    title={`${hour.hour}:00 · 投资 ${human(hour.inMs)} · 收割 ${human(hour.outMs)}`}
                    style={{
                      background:
                        hour.outMs > 0
                          ? `rgba(240,113,120,${0.12 + ratio * 0.7})`
                          : hour.inMs > 0
                            ? 'rgba(110,231,183,0.14)'
                            : undefined
                    }}
                  />
                )
              })}
            </div>
            <div className="hour-scale">
              <span>0</span>
              <span>6</span>
              <span>12</span>
              <span>18</span>
              <span>23</span>
            </div>
            <div className="hint-line">
              每个格子是一小时。颜色越红，说明这一小时里被收割的注意力越多——通常也是下一段守门最该避开的时间。
            </div>
          </div>

          <div className="card">
            <div className="card-head">
              <span className="card-title">注意力债务</span>
              <span className="badge amber">Top {ledger.debt.length}</span>
            </div>
            {ledger.debt.length === 0 ? (
              <div className="empty-feed">本周没有明显的注意力债务。</div>
            ) : (
              <div>
                {ledger.debt.map((item) => (
                  <div className="debt-row" key={item.hour}>
                    <span className="debt-hour">
                      {`${item.hour}`.padStart(2, '0')}:00
                    </span>
                    <span className="debt-app">{item.topApp ? `主要来自 ${item.topApp}` : '零散切换'}</span>
                    <span className="debt-ms">{human(item.outMs)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="hint-line">
              债务不是要还的账，是要改的结构：如果每天同一时段都在这里漏，问题不在意志力，在日程。
            </div>
          </div>
        </div>
      </div>

      <div className="today-line" style={{ marginTop: 22 }}>
        <span>分类口径</span>
        <span className="today-sep" />
        <span>
          <b>{KIND_LABEL.invest}</b> 编辑器、终端、文档、资料
        </span>
        <span className="today-sep" />
        <span>
          <b>{KIND_LABEL.harvest}</b> 信息流、短视频、购物、资讯
        </span>
      </div>
    </div>
  )
}
