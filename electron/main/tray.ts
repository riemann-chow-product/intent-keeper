import { Menu, Tray, app, nativeImage } from 'electron'
import { join } from 'node:path'
import type { AppState } from '../../shared/types'
import { openDiagnosticLog } from './diagnostics'
import type { SessionController } from './session'
import { checkForUpdates } from './updater'
import type { Windows } from './windows'

function iconPath(): string {
  // In dev the resources folder sits next to the project, in production it is
  // copied into the asar resources directory by electron-builder.
  return app.isPackaged
    ? join(process.resourcesPath, 'trayTemplate.png')
    : join(__dirname, '../../resources/trayTemplate.png')
}

export class TrayController {
  private tray: Tray | null = null

  constructor(private windows: Windows, private controller: SessionController) {}

  create(): void {
    const image = nativeImage.createFromPath(iconPath())
    if (image.isEmpty()) console.warn('[tray] icon missing at', iconPath())
    image.setTemplateImage(true)
    this.tray = new Tray(image)
    this.tray.setToolTip('Intent Keeper')
    this.tray.on('click', () => this.windows.focusMain())
    this.refresh(this.controller.snapshot())
  }

  refresh(state: AppState): void {
    if (!this.tray) return
    const active = state.session
    if (active) {
      const total = Math.floor(state.live?.remainingMs ?? 0) / 1000
      const mm = `${Math.floor(total / 60)}`.padStart(2, '0')
      const ss = `${Math.floor(total % 60)}`.padStart(2, '0')
      this.tray.setTitle(` ${mm}:${ss}`)
    } else {
      this.tray.setTitle('')
    }

    const items: Electron.MenuItemConstructorOptions[] = [
      {
        label: active ? `守门中 · ${active.intent.slice(0, 24)}` : '当前没有守门',
        enabled: false
      },
      { type: 'separator' },
      {
        label: '打开 Intent Keeper',
        accelerator: 'CmdOrCtrl+O',
        click: () => this.windows.focusMain()
      },
      {
        label: '今日报告',
        click: () => this.windows.focusMain('report')
      },
      {
        label: '注意力账本',
        click: () => this.windows.focusMain('ledger')
      },
      { type: 'separator' }
    ]

    if (active) {
      const paused = Boolean(state.live?.paused)
      if (paused) {
        items.push(
          { label: '已暂停 · 守门静音', enabled: false },
          { label: '恢复守门', click: () => this.controller.resume() }
        )
      } else {
        items.push(
          { label: '暂停 10 分钟', click: () => this.controller.pause(10) },
          { label: '暂停 30 分钟', click: () => this.controller.pause(30) }
        )
      }
      items.push({
        label: '结束本次守门',
        click: () => {
          this.controller.end('manual')
        }
      })
    } else {
      items.push({
        label: '开始一段守门…',
        click: () => this.windows.focusMain('cockpit')
      })
    }

    items.push(
      { type: 'separator' },
      {
        label: '设置…',
        accelerator: 'CmdOrCtrl+,',
        click: () => this.windows.focusMain('settings')
      },
      { label: '检查更新…', click: () => void checkForUpdates(true) },
      { label: '打开诊断日志', click: () => openDiagnosticLog() },
      { label: '退出', role: 'quit' }
    )

    this.tray.setContextMenu(Menu.buildFromTemplate(items))
  }
}
