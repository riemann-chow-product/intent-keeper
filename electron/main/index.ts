import {
  BrowserWindow,
  Menu,
  Notification,
  app,
  ipcMain,
  nativeTheme,
  shell
} from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { GateResponse, SessionEndReason, Settings } from '../../shared/types'
import { clampMinutes } from '../../shared/duration'
import { installDiagnostics, openDiagnosticLog } from './diagnostics'
import { buildPolicy, refinePolicyWithLlm } from './policy'
import { FocusMonitor } from './monitor'
import { SessionController } from './session'
import { Store } from './store'
import { TrayController } from './tray'
import { checkForUpdates, checkOnLaunch } from './updater'
import { Windows } from './windows'

if (process.env.IK_DATA_DIR) {
  app.setPath('userData', process.env.IK_DATA_DIR)
}

// The UI is static enough that software rendering is plenty, and it keeps the
// app usable on machines where the GPU process is unavailable.
if (process.env.IK_SMOKE === '1' || process.env.IK_SOFTWARE_GPU === '1') {
  app.disableHardwareAcceleration()
}

const windows = new Windows()
const store = new Store()
const monitor = new FocusMonitor()
let tray: TrayController | null = null

let quitting = false

function notify(title: string, body: string): void {
  if (quitting || !Notification.isSupported()) return
  const notification = new Notification({ title, body })
  notification.on('click', () => windows.focusMain('report'))
  notification.show()
}

const controller = new SessionController(
  store,
  monitor,
  (state) => {
    windows.sendState(state)
    tray?.refresh(state)
  },
  (payload) => windows.showGate(payload),
  () => windows.hideGate(),
  (payload) => windows.showNudge(payload),
  () => windows.hideNudge(),
  notify
)

function applySettings(settings: Settings): void {
  if (settings.monitoring) monitor.start()
  else monitor.stop()
  app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin })
}

function registerIpc(): void {
  ipcMain.handle('ik:state', () => controller.snapshot())

  ipcMain.handle('ik:policy-preview', async (_event, intent: string, minutes: number) => {
    const base = buildPolicy(intent || '', clampMinutes(minutes))
    return refinePolicyWithLlm(base, intent, store.settings.llm)
  })

  ipcMain.handle('ik:session-start', async (_event, intent: string, minutes: number) => {
    const planned = clampMinutes(minutes)
    const base = buildPolicy(intent || '', planned)
    const policy = await refinePolicyWithLlm(base, intent, store.settings.llm)
    controller.start(intent, planned, policy)
    return controller.snapshot()
  })

  ipcMain.handle('ik:session-end', (_event, reason: SessionEndReason) => {
    const report = controller.end(reason ?? 'manual')
    return { report, state: controller.snapshot() }
  })

  ipcMain.handle('ik:session-pause', (_event, minutes: number) => {
    controller.pause(Number(minutes) || 10)
    return controller.snapshot()
  })

  ipcMain.handle('ik:session-resume', () => {
    controller.resume()
    return controller.snapshot()
  })

  ipcMain.handle('ik:report', (_event, sessionId: string) => controller.getReport(sessionId))

  ipcMain.handle('ik:set-verdict', (_event, sessionId: string, bundleId: string, verdict: 'intent' | 'out') =>
    controller.setVerdict(sessionId, bundleId, verdict)
  )
  ipcMain.handle('ik:ledger', () => controller.getLedger())

  ipcMain.handle('ik:settings-update', (_event, patch: Partial<Settings>) => {
    const settings = store.updateSettings(patch)
    applySettings(settings)
    return settings
  })

  ipcMain.on('ik:gate-respond', (_event, response: GateResponse) => {
    controller.respondGate(response)
  })
  ipcMain.handle('ik:open-app', (_event, bundleId: string, name?: string) =>
    monitor.reactivate(bundleId, name ?? '')
  )
  ipcMain.on('ik:open-main', () => windows.focusMain())
  ipcMain.on('ik:quit', () => app.quit())
  ipcMain.on('ik:open-data-dir', () => void shell.openPath(store.dataDir))
}

function buildMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        {
          label: '设置…',
          accelerator: 'CmdOrCtrl+,',
          click: () => windows.focusMain('settings')
        },
        { type: 'separator' },
        { label: '检查更新…', click: () => void checkForUpdates(true) },
        { label: '打开诊断日志', click: () => openDiagnosticLog() },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    { role: 'editMenu' },
    {
      label: '视图',
      submenu: [
        { label: '守门台', accelerator: 'CmdOrCtrl+1', click: () => windows.focusMain('cockpit') },
        { label: '报告', accelerator: 'CmdOrCtrl+2', click: () => windows.focusMain('report') },
        { label: '账本', accelerator: 'CmdOrCtrl+3', click: () => windows.focusMain('ledger') },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    { role: 'windowMenu' }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

/** Headless-ish smoke test: boot everything, sample the monitor, then quit. */
async function runSmoke(): Promise<void> {
  console.log('[smoke] userData =', store.dataDir)
  console.log('[smoke] settings =', JSON.stringify(store.settings))
  const policy = buildPolicy('接下来 90 分钟写完注意力守门员的方案初稿', 90)
  console.log('[smoke] archetype =', policy.archetype, '| rules =', policy.rules.length)
  await new Promise((r) => setTimeout(r, 2200))
  console.log('[smoke] front =', JSON.stringify(monitor.front), '| idle =', monitor.idle)
  const session = controller.start('接下来 30 分钟写完守门策略的判定逻辑', 30, policy)
  controller.handleFocus({ name: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92' })
  await new Promise((r) => setTimeout(r, 400))
  controller.handleFocus({ name: 'Safari', bundleId: 'com.apple.Safari' })
  await new Promise((r) => setTimeout(r, 500))
  controller.handleFocus({ name: 'WeChat', bundleId: 'com.tencent.xinWeChat' })
  const gated = controller.snapshot()
  console.log(
    '[smoke] gateShown after wechat =',
    gated.session?.gateShown,
    '| switches =',
    gated.live?.switches,
    '| surface =',
    controller.gateSurface
  )
  controller.respondGate({ action: 'delay' })
  controller.handleFocus({ name: '哔哩哔哩', bundleId: 'tv.danmaku.bili' })
  console.log('[smoke] surface for video =', controller.gateSurface)
  controller.respondGate({ action: 'delay' })

  // Pause: the clock must stop, and a switch while paused must not be gated.
  const beforePause = controller.snapshot()
  controller.pause(10)
  await new Promise((r) => setTimeout(r, 900))
  const duringPause = controller.snapshot()
  const gatesBefore = duringPause.session?.gateShown ?? 0
  controller.handleFocus({ name: 'WeChat', bundleId: 'com.tencent.xinWeChat' })
  const gatedWhilePaused = (controller.snapshot().session?.gateShown ?? 0) - gatesBefore
  controller.resume()
  const afterResume = controller.snapshot()
  // Meeting mode: a call app must not raise a gate, and quiet must end on leave.
  const gatesBeforeMeeting = controller.snapshot().session?.gateShown ?? 0
  controller.handleFocus({ name: '腾讯会议', bundleId: 'com.tencent.meeting' })
  const inMeeting = controller.snapshot()
  controller.handleFocus({ name: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92' })
  const afterMeeting = controller.snapshot()
  console.log(
    '[smoke] meeting: quiet =',
    inMeeting.live?.quiet,
    '| gates during meeting =',
    (inMeeting.session?.gateShown ?? 0) - gatesBeforeMeeting,
    '| quiet after leave =',
    afterMeeting.live?.quiet
  )

  console.log(
    '[smoke] pause: remaining',
    beforePause.live?.remainingMs,
    '->',
    duringPause.live?.remainingMs,
    '-> after resume',
    afterResume.live?.remainingMs,
    '| paused =',
    duringPause.live?.paused,
    '| gates while paused =',
    gatedWhilePaused
  )
  controller.handleFocus({ name: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92' })
  await new Promise((r) => setTimeout(r, 1200))
  console.log('[smoke] duration clamp: 3 ->', clampMinutes(3), '| 900 ->', clampMinutes(900))
  const report = controller.end('manual')
  console.log(
    '[smoke] session =',
    session.id,
    '| delayed =',
    report?.delayed,
    '| deferred =',
    JSON.stringify(report?.deferred),
    '| ambiguous =',
    report?.ambiguousMs,
    '| score =',
    report?.score
  )
  console.log(
    '[smoke] recovery:',
    report?.recovery.title,
    '|',
    report?.recovery.reason,
    '| steps',
    report?.recovery.steps.length
  )
  const reclassified = controller.setVerdict(session.id, 'tv.danmaku.bili', 'intent')
  console.log(
    '[smoke] verdict: consistency',
    report?.consistency.toFixed(2),
    '->',
    reclassified?.consistency.toFixed(2),
    '| corrected =',
    reclassified?.apps.find((a) => a.bundleId === 'tv.danmaku.bili')?.corrected
  )
  console.log('[smoke] ledger days =', controller.getLedger().days.length)
  store.flush()
  app.quit()
}

/** Screenshot harness used during development to eyeball the real renderer. */
async function runShots(dir: string): Promise<void> {
  mkdirSync(dir, { recursive: true })
  const shots: Array<{ name: string; view: string; width: number; height: number; transparent?: boolean }> = [
    { name: 'cockpit', view: 'cockpit', width: 1200, height: 820 },
    { name: 'policy', view: 'policy', width: 1200, height: 820 },
    { name: 'active', view: 'active', width: 1200, height: 820 },
    { name: 'report', view: 'report', width: 1200, height: 820 },
    { name: 'report-detail', view: 'report', width: 1200, height: 2000 },
    { name: 'ledger', view: 'ledger', width: 1200, height: 820 },
    { name: 'settings', view: 'settings', width: 1200, height: 820 },
    { name: 'gate', view: 'gate', width: 640, height: 400, transparent: true },
    { name: 'nudge', view: 'nudge', width: 424, height: 112, transparent: true },
    { name: 'paused', view: 'paused', width: 1200, height: 820 },
    { name: 'meeting', view: 'meeting', width: 1200, height: 820 }
  ]

  for (const shot of shots) {
    const win = new BrowserWindow({
      width: shot.width,
      height: shot.height,
      show: false,
      frame: false,
      transparent: !!shot.transparent,
      backgroundColor: shot.transparent ? '#00000000' : '#0A0C0F',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: false,
        backgroundThrottling: false
      }
    })
    const file = join(__dirname, '../renderer/index.html')
    await win.loadFile(file, { query: { mock: shot.view, view: shot.view } })
    // Freeze entry animations so the capture always shows the settled state.
    await win.webContents.insertCSS('*,*::before,*::after{animation:none!important;transition:none!important}')
    await new Promise((r) => setTimeout(r, 1600))
    const image = await win.webContents.capturePage()
    const target = join(dir, `${shot.name}.png`)
    writeFileSync(target, image.toPNG())
    console.log('[shot]', target)
    win.destroy()
  }
  app.quit()
}

const singleInstance = app.requestSingleInstanceLock()
if (!singleInstance) {
  app.quit()
} else {
  app.on('second-instance', () => windows.focusMain())

  app.whenReady().then(async () => {
    installDiagnostics()
    nativeTheme.themeSource = 'dark'
    app.setAboutPanelOptions({
      applicationName: 'Intent Keeper',
      applicationVersion: app.getVersion(),
      credits: '意图守门 · 上下文保护 · 复盘反馈'
    })
    registerIpc()
    buildMenu()
    controller.init()

    if (process.env.IK_SHOT) {
      await runShots(process.env.IK_SHOT)
      return
    }

    windows.createMain()
    tray = new TrayController(windows, controller)
    tray.create()

    monitor.on('focus', (app_) => controller.handleFocus(app_))
    monitor.on('idle', (idle: boolean) => controller.setIdle(idle))
    applySettings(store.settings)
    checkOnLaunch()

    if (process.env.IK_SMOKE === '1') await runSmoke()

    app.on('activate', () => windows.focusMain())
  })

  app.on('before-quit', () => {
    quitting = true
    if (controller.current) controller.end('abandoned')
    monitor.stop()
    store.flush()
  })

  // Attention tools should stay alive in the tray even with no windows open.
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
