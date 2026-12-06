import { useState } from 'react'
import type { AppVerdict, Report } from '@shared/types'
import { api } from '../lib/api'
import { categoryLabel, dateLabel, firstName, hhmm, human, pct, timeRange } from '../lib/format'
import { Donut, TimelineStrip } from './charts'

interface Props {
  report: Report
  onNewSession: () => void
  onOpenLedger: () => void
  onReportChange: (report: Report) => void
}

export function ReportView({ report, onNewSession, onOpenLedger, onReportChange }: Props) {
  const [recovered, setRecovered] = useState(false)
  const [opened, setOpened] = useState<string[]>([])
  const maxCount = Math.max(1, ...report.topInterrupters.map((item) => item.count))
  const deferredTotal = report.deferred.reduce((sum, item) => sum + item.count, 0)

  const changeVerdict = async (app: AppVerdict, verdict: 'intent' | 'out') => {
    const next = await api.setVerdict(report.sessionId, app.bundleId || app.app, verdict)
    if (next) onReportChange(next)
  }

  return (
    <div className="content fade-in">
      <div className="eyebrow">注意力切换报告 · {dateLabel(report.startedAt)}</div>
      <h1 className="page-title" style={{ fontSize: 22, marginTop: 14, lineHeight: 1.45, maxWidth: 720 }}>
        {report.intent}
      </h1>
      <p className="page-sub">
        {timeRange(report.startedAt, report.endedAt)} · {human(report.totalMs)} · {report.archetypeLabel}
        {report.pausedMs > 0 ? ` · 其中暂停 ${human(report.pausedMs)}` : ''}
      </p>

      <div className="card" style={{ marginTop: 24 }}>
        <div className="score-row">
          <div className="donut-wrap">
            <Donut value={report.consistency} score={report.score} />
            <div className="donut-center">
              <div className="donut-score num">{report.score}</div>
              <div className="donut-label">守门评分</div>
            </div>
          </div>
          <div className="report-stats">
            <div className="rstat">
              <span className="rstat-label">意图内时间</span>
              <span className="rstat-value">{human(report.inIntentMs)}</span>
            </div>
            <div className="rstat">
              <span className="rstat-label">意图外时间</span>
              <span className="rstat-value" style={{ color: report.outIntentMs > 0 ? 'var(--amber)' : undefined }}>
                {human(report.outIntentMs)}
              </span>
            </div>
            <div className="rstat">
              <span className="rstat-label">意图一致性</span>
              <span className="rstat-value" style={{ color: 'var(--mint)' }}>
                {pct(report.consistency)}
              </span>
            </div>
            <div className="rstat">
              <span className="rstat-label">上下文切换</span>
              <span className="rstat-value">{report.switches} 次</span>
            </div>
            <div className="rstat">
              <span className="rstat-label">平均停留</span>
              <span className="rstat-value">{human(report.avgDwellMs)}</span>
            </div>
            <div className="rstat">
              <span className="rstat-label">最长连续</span>
              <span className="rstat-value">{human(report.longestStreakMs)}</span>
            </div>
          </div>
        </div>
      </div>

      {report.ambiguousMs > 0 ? (
        <div className="caveat-line">
          <span className="dot amber" />
          浏览器 {human(report.ambiguousMs)} 无法区分站点，按「资料查阅」计入意图内。这一项不是确定的投资。
        </div>
      ) : null}

      <div className="card timeline-card">
        <div className="card-head">
          <span className="card-title">注意力时间线</span>
          <span className="badge">
            守门 {report.gateShown} 次 · 延迟 {report.delayed} 次 · 放行 {report.allowedOnce} 次
          </span>
        </div>
        <TimelineStrip segments={report.timeline} />
        <div className="tl-legend">
          <span>
            <i className="dot mint" style={{ display: 'inline-block' }} /> 意图内（按应用类别着色）
          </span>
          <span>
            <i className="dot rose" style={{ display: 'inline-block' }} /> 意图外
          </span>
          <span>共 {report.timeline.length} 段连续上下文</span>
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <div className="card-head">
            <span className="card-title">打断源</span>
            <span className="badge">按次数排序</span>
          </div>
          {report.topInterrupters.length === 0 ? (
            <div className="empty-feed">这段没有意图外的切换。守门没有触发，上下文是完整的。</div>
          ) : (
            <div className="bars">
              {report.topInterrupters.map((item) => (
                <div className="bar-row" key={item.bundleId || item.app}>
                  <span className="bar-name">{item.app}</span>
                  <span className="bar-track">
                    <span
                      className="bar-fill"
                      style={{ width: `${Math.max(6, (item.count / maxCount) * 100)}%` }}
                    />
                  </span>
                  <span className="bar-value">
                    {item.count} 次 · {human(item.ms)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="hint-line" style={{ marginTop: 16 }}>
            打断源不是用来自责的：它告诉你下一段该把哪个入口整段延迟，而不是每次重新判断一次。
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <span className="card-title">这次说明了什么</span>
          </div>
          <div className="insight-stack">
            {report.insights.slice(0, 3).map((insight, index) => (
              <div className={`insight ${insight.tone}`} key={index}>
                <div className="insight-title">{insight.title}</div>
                <div className="insight-body">{insight.body}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card verdict-card">
        <div className="card-head">
          <span className="card-title">这次算投资还是收割？</span>
          <span className="badge">可改判</span>
        </div>
        <div className="verdict-list">
          {report.apps.slice(0, 7).map((app) => (
            <div className="verdict-row" key={app.bundleId || app.app}>
              <span className="verdict-name">
                {app.app}
                {app.corrected ? <span className="corrected-dot" title="你改判过" /> : null}
              </span>
              <span className="verdict-where">
                {categoryLabel(app.category)} · {human(app.ms)} · {app.visits} 次
              </span>
              <div className="verdict-toggle">
                <button
                  className={app.inIntent ? 'on intent' : ''}
                  onClick={() => void changeVerdict(app, 'intent')}
                >
                  意图内
                </button>
                <button
                  className={!app.inIntent ? 'on out' : ''}
                  onClick={() => void changeVerdict(app, 'out')}
                >
                  意图外
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="hint-line">
          分类表只是先验。改一次，这份报告和本周账本都会跟着变。
        </div>
      </div>

      {report.deferred.length > 0 ? (
        <div className="card deferred-card">
          <div className="card-head">
            <span className="card-title">被延迟的入口</span>
            <span className="badge amber">共 {deferredTotal} 次</span>
          </div>
          <div className="deferred-list">
            {report.deferred.map((item) => {
              const key = item.bundleId || item.app
              const isOpen = opened.includes(key)
              return (
                <div className="deferred-row" key={key}>
                  <span className="app-icon small">{firstName(item.app)}</span>
                  <span className="deferred-name">{item.app}</span>
                  <span className="badge">{categoryLabel(item.category)}</span>
                  <span className="deferred-meta">
                    {item.count > 1 ? `延迟 ${item.count} 次` : '延迟 1 次'} · 最近 {hhmm(item.lastAt)}
                  </span>
                  <button
                    className="btn-ghost tiny"
                    onClick={() => {
                      void api.openApp(item.bundleId, item.app)
                      setOpened((current) => (current.includes(key) ? current : [...current, key]))
                    }}
                  >
                    {isOpen ? '已打开' : '现在处理'}
                  </button>
                </div>
              )
            })}
          </div>
          <div className="hint-line">
            这些入口没有丢，只是挪到了守门结束之后。现在处理，或者继续放着——决定权在你，不在守门员。
          </div>
        </div>
      ) : null}

      <div className="recovery">
        <div className="row-between">
          <div>
            <div className="card-label" style={{ color: 'var(--mint)' }}>
              恢复建议
            </div>
            <div style={{ fontSize: 15, fontWeight: 600, marginTop: 6 }}>{report.recovery.title}</div>
            {report.recovery.reason ? (
              <div className="recovery-reason">{report.recovery.reason}</div>
            ) : null}
          </div>
          <span className="badge mint">建议 {report.recovery.minutes} 分钟</span>
        </div>
        <ul className="recovery-steps">
          {report.recovery.steps.map((step, index) => (
            <li key={index}>
              <b>0{index + 1}</b>
              {step}
            </li>
          ))}
        </ul>
        <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
          <button
            className="btn-ghost"
            onClick={() => setRecovered(true)}
            style={recovered ? { color: 'var(--mint)', borderColor: 'rgba(110,231,183,0.35)' } : undefined}
          >
            {recovered ? '已记录恢复' : '开始恢复'}
          </button>
          <button className="btn-primary" style={{ height: 36, fontSize: 12.5, padding: '0 16px' }} onClick={onNewSession}>
            开始下一段守门
          </button>
          <button className="btn-ghost" onClick={onOpenLedger}>
            看本周账本
          </button>
        </div>
      </div>
    </div>
  )
}
