import { app, BrowserWindow, screen, shell } from 'electron'
import { join } from 'node:path'
import type { GatePayload } from '../../shared/types'

const isDev = !!process.env.ELECTRON_RENDERER_URL
const preload = join(__dirname, '../preload/index.js')

function rendererFile(): string {
  return join(__dirname, '../renderer/index.html')
}

function load(win: BrowserWindow, query: Record<string, string> = {}): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (isDev && devUrl) {
    const url = new URL(devUrl)
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
    void win.loadURL(url.toString())
  } else {
    void win.loadFile(rendererFile(), { query })
  }
}

export class Windows {
  main: BrowserWindow | null = null
  gate: BrowserWindow | null = null

  createMain(): BrowserWindow {
    if (this.main && !this.main.isDestroyed()) return this.main
    const win = new BrowserWindow({
      width: 1200,
      height: 820,
      minWidth: 1020,
      minHeight: 700,
      show: false,
      backgroundColor: '#0A0C0F',
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 20, y: 22 },
      title: 'Intent Keeper',
      webPreferences: {
        preload,
        contextIsolation: true,
        sandbox: false,
        nodeIntegration: false
      }
    })

    win.once('ready-to-show', () => {
      if (process.env.IK_SMOKE !== '1') win.show()
    })
    win.on('closed', () => {
      this.main = null
    })
    win.webContents.setWindowOpenHandler(({ url }) => {
      void shell.openExternal(url)
      return { action: 'deny' }
    })
    load(win)
    this.main = win
    return win
  }

  private ensureGate(): BrowserWindow {
    if (this.gate && !this.gate.isDestroyed()) return this.gate
    const win = new BrowserWindow({
      width: 640,
      height: 400,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: true,
      alwaysOnTop: true,
      title: 'Intent Keeper Gate',
      webPreferences: {
        preload,
        contextIsolation: true,
        sandbox: false,
        nodeIntegration: false
      }
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    win.on('closed', () => {
      this.gate = null
    })
    load(win, { view: 'gate' })
    this.gate = win
    return win
  }

  showGate(payload: GatePayload): void {
    // Smoke tests exercise the decision logic without flashing a window.
    if (process.env.IK_SMOKE === '1') return
    const win = this.ensureGate()
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const bounds = win.getBounds()
    const x = Math.round(display.bounds.x + (display.bounds.width - bounds.width) / 2)
    const y = Math.round(display.bounds.y + Math.max(64, display.bounds.height * 0.14))
    win.setPosition(x, y, false)

    const send = () => {
      win.webContents.send('ik:gate', payload)
      win.show()
      win.focus()
      app.focus({ steal: true })
    }
    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', send)
    } else {
      send()
    }
  }

  hideGate(): void {
    if (this.gate && !this.gate.isDestroyed()) {
      this.gate.webContents.send('ik:gate-close')
      this.gate.hide()
    }
  }

  sendState(state: unknown): void {
    if (this.main && !this.main.isDestroyed()) {
      this.main.webContents.send('ik:state', state)
    }
  }

  focusMain(route?: string): void {
    const win = this.createMain()
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (route) win.webContents.send('ik:route', route)
  }
}
