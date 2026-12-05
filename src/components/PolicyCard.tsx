import type { GateAction, GatePolicy, PolicyRule } from '@shared/types'
import { categoryLabel } from '../lib/format'

const COLUMNS: Array<{ action: GateAction; label: string; dot: string; chip: string }> = [
  { action: 'allow', label: '直接放行', dot: 'mint', chip: 'allow' },
  { action: 'guard', label: '先问再放', dot: 'amber', chip: 'guard' },
  { action: 'block', label: '延迟到结束', dot: 'rose', chip: 'block' }
]

function appsOf(rules: PolicyRule[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const rule of rules) {
    for (const app of rule.apps) {
      if (seen.has(app)) continue
      seen.add(app)
      out.push(app)
    }
  }
  return out
}

export function PolicyCard({ policy }: { policy: GatePolicy }) {
  return (
    <div className="card policy fade-in">
      <div className="card-head">
        <div className="row-between" style={{ gap: 10 }}>
          <span className="card-title">守门策略</span>
          <span className="badge">{policy.archetypeLabel}</span>
        </div>
        <span className={`badge ${policy.source === 'llm' ? 'blue' : 'mint'}`}>
          {policy.source === 'llm' ? 'LLM 增强' : '本地意图引擎'}
        </span>
      </div>
      <p className="policy-summary">{policy.summary}</p>

      <div className="policy-grid">
        {COLUMNS.map((column) => {
          const rules = policy.rules.filter((rule) => rule.action === column.action)
          const apps = appsOf(rules)
          return (
            <div className="policy-col" key={column.action}>
              <div className="policy-col-head">
                <span className={`dot ${column.dot}`} />
                {column.label}
                <span style={{ marginLeft: 'auto', color: 'var(--text-3)', fontWeight: 400 }}>
                  {rules.length} 类
                </span>
              </div>
              <div className="chip-list">
                {rules.map((rule) => (
                  <span className={`chip ${column.chip}`} key={rule.category} title={rule.reason}>
                    {categoryLabel(rule.category)}
                  </span>
                ))}
                {rules.length === 0 ? <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>无</span> : null}
              </div>
              {apps.length > 0 ? <div className="policy-example">例：{apps.slice(0, 4).join('、')}</div> : null}
            </div>
          )
        })}
      </div>

      <details className="rationale">
        <summary>
          <span className="chev">
            <svg width="9" height="9" viewBox="0 0 9 9" fill="none" stroke="currentColor" strokeWidth="1.4">
              <path d="M3 1.5 6 4.5 3 7.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          判断依据 · {policy.rationale.length} 条
        </summary>
        <ul className="rationale-list">
          {policy.rationale.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      </details>
    </div>
  )
}
