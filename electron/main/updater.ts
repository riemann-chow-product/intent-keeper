import { dialog, shell } from 'electron'
import { autoUpdater } from 'electron-updater'

/**
 * Update checks are only meaningful for a packaged build. In dev, smoke and
 * screenshot runs there is no `latest-mac.yml` to read, so the wrapper stays
 * completely inert and the app behaves exactly as before.
 */
const enabled = process.env.NODE_ENV !== 'test' && process.env.IK_SMOKE !== '1' && process.env.IK_SHOT == null

let checking = false

export function isUpdateEnabled(): boolean {
  return enabled
}

async function ask(message: string, buttons: string[], defaultId = 0): Promise<number> {
  const result = await dialog.showMessageBox({ type: 'question', buttons, defaultId, message })
  return result.response
}

export async function checkForUpdates(manual = false): Promise<void> {
  if (!enabled || checking) return
  checking = true
  try {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true
    const result = await autoUpdater.checkForUpdates()
    const version = result?.updateInfo?.version
    if (!version) {
      if (manual) {
        await ask(`You are on the latest version (${autoUpdater.currentVersion.version}).`, ['OK'])
      }
      return
    }
    const answer = await ask(
      `Version ${version} is available (current: ${autoUpdater.currentVersion.version}). Download it now?`,
      ['Download', 'Not now'],
      0
    )
    if (answer !== 0) return
    await autoUpdater.downloadUpdate()
    const installAnswer = await ask(
      `Version ${version} is ready. Restart to install it?`,
      ['Restart now', 'Later'],
      0
    )
    if (installAnswer === 0) autoUpdater.quitAndInstall(false, true)
  } catch (error) {
    // Offline, a missing metadata file or a flaky network must never interrupt
    // an attention session. Only the manual check says anything at all.
    console.warn('[update] check failed', error)
    if (manual) {
      await ask('The update check failed. You can download the latest build from the GitHub release page.', [
        'Open release page',
        'OK'
      ]).then((response) => {
        if (response === 0) void shell.openExternal('https://github.com/riemann-chow-product/intent-keeper/releases/latest')
      })
    }
  } finally {
    checking = false
  }
}

/** One quiet check on launch; failures are logged but never shown. */
export function checkOnLaunch(): void {
  if (!enabled) return
  setTimeout(() => void checkForUpdates(false), 4000).unref?.()
}
