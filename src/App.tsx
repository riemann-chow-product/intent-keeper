import { useCallback, useEffect, useState } from 'react'
import type { AppState, Ledger, Report, Settings } from '@shared/types'
import { api } from './lib/api'
import { gatePayload } from './lib/mock'
import { Sidebar, type View } from './components/Sidebar'
import { Cockpit } from './components/Cockpit'
import { ActiveSession } from './components/ActiveSession'
import { ReportView } from './components/ReportView'
import { LedgerView } from './components/LedgerView'
import { SettingsView } from './components/SettingsView'
import { Gate } from './components/Gate'
import { Nudge } from './components/Nudge'

const viewParam = new URLSearchParams(window.location.search).get('view')
if (viewParam === 'gate' || viewParam === 'nudge') document.body.classList.add('gate-window')

const SAMPLE_INTENT = '接下来 90 分钟写完《意图守门员》的产品方案初稿'

function MainApp({ mock }: { mock: string }) {
  const [state, setState] = useState<AppState | null>(null)
  const [view, setView] = useState<View>(() => {
    if (mock === 'report' || mock === 'ledger' || mock === 'settings') return mock
    return 'cockpit'
  })
  const [report, setReport] = useState<Report | null>(null)
  const [ledger, setLedger] = useState<Ledger | null>(null)

  useEffect(() => {
    void api.getState().then(setState)
    return api.onState((next) => setState(next))
  }, [])

  useEffect(() => {
    return api.onRoute((route) => {
      void changeView(route as View)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const changeView = useCallback(
    async (next: View) => {
      setView(next)
      if (next === 'ledger') setLedger(await api.getLedger())
      if (next === 'report' && !report) {
        const id = state?.history[0]?.id
        if (id) setReport(await api.getReport(id))
      }
    },
    [report, state]
  )

  useEffect(() => {
    if (mock === 'ledger') void api.getLedger().then(setLedger)
    if (mock === 'report') void api.getReport('').then((next) => setReport(next))
  }, [mock])

  const openReport = async (sessionId: string) => {
    const next = await api.getReport(sessionId)
    setReport(next)
    setView('report')
  }

  const updateSettings = async (patch: Partial<Settings>) => {
    const next = await api.updateSettings(patch)
    setState((current) => (current ? { ...current, settings: next } : current))
  }

  if (!state) {
    return (
      <div className="shell">
        <Sidebar view={view} onChange={() => undefined} state={null} />
        <main className="main">
          <div className="content">
            <div className="eyebrow">Intent Keeper</div>
            <h1 className="page-title">正在读取本机注意力数据…</h1>
          </div>
        </main>
      </div>
    )
  }

  const activeSession = state.session

  return (
    <div className="shell">
      <Sidebar view={view} onChange={(next) => void changeView(next)} state={state} />
      <main className="main">
        {view === 'cockpit' && activeSession ? (
          <ActiveSession
            state={state}
            onEnd={(nextReport, nextState) => {
              setReport(nextReport)
              setState(nextState)
              setView('report')
            }}
          />
        ) : null}

        {view === 'cockpit' && !activeSession ? (
          <Cockpit
            state={state}
            initialIntent={mock === 'policy' ? SAMPLE_INTENT : ''}
            onStarted={(next) => {
              setState(next)
              setView('cockpit')
            }}
            onOpenReport={(id) => void openReport(id)}
          />
        ) : null}

        {view === 'report' ? (
          report ? (
            <ReportView
              report={report}
              onNewSession={() => setView('cockpit')}
              onOpenLedger={() => void changeView('ledger')}
              onReportChange={setReport}
            />
          ) : (
            <div className="content">
              <div className="eyebrow">切换报告</div>
              <h1 className="page-title">还没有可看的报告</h1>
              <p className="page-sub">完成一段守门后，这里会生成注意力切换报告。</p>
            </div>
          )
        ) : null}

        {view === 'ledger' ? (
          ledger ? (
            <LedgerView ledger={ledger} />
          ) : (
            <div className="content">
              <div className="eyebrow">注意力账本</div>
              <h1 className="page-title">正在汇总本周数据…</h1>
            </div>
          )
        ) : null}

        {view === 'settings' ? (
          <SettingsView settings={state.settings} dataDir={state.dataDir} onChange={(patch) => void updateSettings(patch)} />
        ) : null}
      </main>
    </div>
  )
}

export default function App() {
  const params = new URLSearchParams(window.location.search)
  const currentView = params.get('view')
  const mockParam = params.get('mock') ?? ''

  if (currentView === 'gate') {
    return <Gate mock={mockParam ? gatePayload : undefined} />
  }
  if (currentView === 'nudge') {
    return <Nudge mock={mockParam ? { ...gatePayload, severity: 'guard', autoDismissSec: 8 } : undefined} />
  }
  return <MainApp mock={mockParam} />
}
