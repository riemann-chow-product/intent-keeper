import { useState } from 'react'
import type { Settings } from '@shared/types'

interface Props {
  settings: Settings
  dataDir?: string
  onChange: (patch: Partial<Settings>) => void
}

function Toggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return <button className={`switch ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on} />
}

export function SettingsView({ settings, dataDir, onChange }: Props) {
  const [allowInput, setAllowInput] = useState('')

  const addAllow = () => {
    const value = allowInput.trim()
    if (!value) return
    // Bundle ids are case-insensitive, so `Terminal` and `terminal` are one entry.
    const exists = settings.globalAllowlist.some((item) => item.trim().toLowerCase() === value.toLowerCase())
    if (!exists) {
      onChange({ globalAllowlist: [...settings.globalAllowlist, value] })
    }
    setAllowInput('')
  }

  return (
    <div className="content fade-in">
      <div className="eyebrow">设置</div>
      <h1 className="page-title">守门规则</h1>
      <p className="page-sub">默认全部本地运行，不上传意图、不记录屏幕内容，只读取前台应用名。</p>

      <div className="setting-section">
        <div className="card">
          <div className="card-head">
            <span className="card-title">监测与守门</span>
            <span className={`badge ${settings.monitoring ? 'mint' : ''}`}>
              {settings.monitoring ? '监测中' : '已暂停'}
            </span>
          </div>
          <div className="setting-row">
            <div className="setting-text">
              <b>监测前台应用</b>
              <span>通过 macOS Launch Services 读取当前前台应用，不需要辅助功能权限，也不截屏。</span>
            </div>
            <Toggle on={settings.monitoring} onClick={() => onChange({ monitoring: !settings.monitoring })} />
          </div>
          <div className="setting-row">
            <div className="setting-text">
              <b>启用意图守门</b>
              <span>关掉后仍然记录切换与报告，只是不再弹出确认窗口。</span>
            </div>
            <Toggle on={settings.gateEnabled} onClick={() => onChange({ gateEnabled: !settings.gateEnabled })} />
          </div>
          <div className="setting-row">
            <div className="setting-text">
              <b>自动延迟</b>
              <span>守门窗口无人处理时，默认选择「延迟到结束后」，避免硬拦。</span>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {[10, 20, 30].map((value) => (
                <button
                  key={value}
                  className={`chip-btn ${settings.overlayAutoDismissSec === value ? 'active' : ''}`}
                  onClick={() => onChange({ overlayAutoDismissSec: value })}
                >
                  {value} 秒
                </button>
              ))}
            </div>
          </div>
          <div className="setting-row">
            <div className="setting-text">
              <b>守门结束通知</b>
              <span>结束后弹一条系统通知，并可直接跳到报告。</span>
            </div>
            <Toggle on={settings.notifyOnEnd} onClick={() => onChange({ notifyOnEnd: !settings.notifyOnEnd })} />
          </div>
          <div className="setting-row">
            <div className="setting-text">
              <b>开机自启</b>
              <span>让守门常驻在菜单栏，随时可用。</span>
            </div>
            <Toggle on={settings.launchAtLogin} onClick={() => onChange({ launchAtLogin: !settings.launchAtLogin })} />
          </div>
        </div>
      </div>

      <div className="setting-section">
        <div className="card">
          <div className="card-head">
            <span className="card-title">常驻白名单</span>
            <span className="badge">{settings.globalAllowlist.length} 个</span>
          </div>
          <div className="setting-text">
            <span>
              这些应用永远不触发守门。应用名、完整 bundle id 或 bundle id 前缀都可以，例如{' '}
              <code className="mono">WPS Office</code>、<code className="mono">com.workbuddy.workbuddy-ai</code> 或{' '}
              <code className="mono">com.kingsoft.wpsoffice</code>（前缀会覆盖同一系列的所有变体，如{' '}
              <code className="mono">.mac</code>）。
            </span>
          </div>
          <div className="allow-editor">
            <input
              className="field"
              value={allowInput}
              placeholder="应用名或 bundle id"
              onChange={(event) => setAllowInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') addAllow()
              }}
            />
            <button className="btn-ghost" onClick={addAllow}>
              添加
            </button>
          </div>
          <div className="allow-chips">
            {settings.globalAllowlist.length === 0 ? (
              <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>还没有常驻白名单</span>
            ) : (
              settings.globalAllowlist.map((item) => (
                <span className="chip allow" key={item}>
                  {item}
                  <button
                    className="x"
                    onClick={() =>
                      onChange({ globalAllowlist: settings.globalAllowlist.filter((value) => value !== item) })
                    }
                  >
                    ×
                  </button>
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="setting-section">
        <div className="card">
          <div className="card-head">
            <span className="card-title">策略引擎</span>
            <span className={`badge ${settings.llm.enabled ? 'blue' : 'mint'}`}>
              {settings.llm.enabled ? 'LLM 增强' : '本地引擎'}
            </span>
          </div>
          <div className="setting-row">
            <div className="setting-text">
              <b>用 LLM 微调守门策略</b>
              <span>
                可选。LLM 只能把策略收得更严（放行 → 先问 → 延迟），不能放宽，避免一次错误补全把微信放进来。失败时自动回退本地引擎。
              </span>
            </div>
            <Toggle
              on={settings.llm.enabled}
              onClick={() => onChange({ llm: { ...settings.llm, enabled: !settings.llm.enabled } })}
            />
          </div>
          {settings.llm.enabled ? (
            <>
              <div className="field-row">
                <input
                  className="field"
                  value={settings.llm.baseUrl}
                  placeholder="https://api.openai.com/v1"
                  onChange={(event) => onChange({ llm: { ...settings.llm, baseUrl: event.target.value } })}
                />
                <input
                  className="field"
                  value={settings.llm.model}
                  placeholder="gpt-4o-mini"
                  onChange={(event) => onChange({ llm: { ...settings.llm, model: event.target.value } })}
                />
              </div>
              <div style={{ marginTop: 10 }}>
                <input
                  className="field"
                  type="password"
                  value={settings.llm.apiKey}
                  placeholder="API Key（只保存在本机）"
                  onChange={(event) => onChange({ llm: { ...settings.llm, apiKey: event.target.value } })}
                />
              </div>
              <div className="hint-line">
                只发送意图文本和类别策略，不发送应用内容、窗口标题或历史记录。
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="setting-section">
        <div className="card">
          <div className="card-head">
            <span className="card-title">数据</span>
            <span className="badge">本地 JSON</span>
          </div>
          <div className="setting-text">
            <span>所有守门记录保存在本机，保留 60 天，随时可以直接删除文件。</span>
          </div>
          <div className="data-path">{dataDir ?? '~/Library/Application Support/Intent Keeper'}</div>
          <div className="hint-line">
            卸载时连同该目录一起删除即可，不会残留后台进程或开机项（除非你开启了自启）。
          </div>
        </div>
      </div>
    </div>
  )
}
