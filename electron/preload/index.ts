import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppState,
  GatePayload,
  GateResponse,
  IkApi,
  Report,
  SessionEndReason,
  Settings
} from '../../shared/types'

const api: IkApi = {
  getState: () => ipcRenderer.invoke('ik:state') as Promise<AppState>,
  previewPolicy: (intent: string, minutes: number) =>
    ipcRenderer.invoke('ik:policy-preview', intent, minutes),
  startSession: (intent: string, minutes: number) =>
    ipcRenderer.invoke('ik:session-start', intent, minutes) as Promise<AppState>,
  endSession: (reason: SessionEndReason) =>
    ipcRenderer.invoke('ik:session-end', reason) as Promise<{ report: Report; state: AppState }>,
  getReport: (sessionId: string) => ipcRenderer.invoke('ik:report', sessionId) as Promise<Report | null>,
  getLedger: () => ipcRenderer.invoke('ik:ledger'),
  updateSettings: (patch: Partial<Settings>) =>
    ipcRenderer.invoke('ik:settings-update', patch) as Promise<Settings>,
  respondGate: (response: GateResponse) => ipcRenderer.send('ik:gate-respond', response),
  pauseSession: (minutes: number) => ipcRenderer.invoke('ik:session-pause', minutes) as Promise<AppState>,
  resumeSession: () => ipcRenderer.invoke('ik:session-resume') as Promise<AppState>,
  setVerdict: (sessionId: string, bundleId: string, verdict: 'intent' | 'out') =>
    ipcRenderer.invoke('ik:set-verdict', sessionId, bundleId, verdict) as Promise<Report>,
  openApp: (bundleId: string, name?: string) =>
    ipcRenderer.invoke('ik:open-app', bundleId, name) as Promise<boolean>,
  openMain: () => ipcRenderer.send('ik:open-main'),
  quit: () => ipcRenderer.send('ik:quit'),
  onState: (cb: (state: AppState) => void) => {
    const handler = (_event: unknown, state: AppState) => cb(state)
    ipcRenderer.on('ik:state', handler)
    return () => ipcRenderer.removeListener('ik:state', handler)
  },
  onGate: (cb: (payload: GatePayload) => void) => {
    const handler = (_event: unknown, payload: GatePayload) => cb(payload)
    ipcRenderer.on('ik:gate', handler)
    return () => ipcRenderer.removeListener('ik:gate', handler)
  },
  onGateClose: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('ik:gate-close', handler)
    return () => ipcRenderer.removeListener('ik:gate-close', handler)
  },
  onRoute: (cb: (route: string) => void) => {
    const handler = (_event: unknown, route: string) => cb(route)
    ipcRenderer.on('ik:route', handler)
    return () => ipcRenderer.removeListener('ik:route', handler)
  }
}

contextBridge.exposeInMainWorld('ik', api)
