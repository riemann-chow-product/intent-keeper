import { app, shell } from 'electron'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const MAX_BYTES = 256 * 1024
const HEADER = 'Intent Keeper diagnostic log'

let file = ''

function stamp(): string {
  return new Date().toISOString()
}

/** Keep the tail when the log grows past its budget; exported for tests. */
export function rollLog(content: string): string {
  return content.length > MAX_BYTES ? content.slice(-MAX_BYTES) : content
}

/** Keep the most recent tail so a long-running install stays bounded. */
export function appendDiagnostic(text: string): void {
  if (!file) return
  try {
    const line = `${stamp()} ${text}\n`
    if (existsSync(file)) writeFileSync(file, rollLog(readFileSync(file, 'utf8')), 'utf8')
    appendFileSync(file, line, 'utf8')
  } catch {
    // A diagnostic log must never be the reason the app crashes.
  }
}

function describe(reason: unknown): string {
  if (reason instanceof Error) {
    return `${reason.name}: ${reason.message}\n${reason.stack ?? ''}`
  }
  return String(reason)
}

export function diagnosticPath(): string {
  return file
}

export function openDiagnosticLog(): void {
  if (file && !existsSync(file)) writeFileSync(file, `${HEADER}\n`, 'utf8')
  if (file) void shell.openPath(file)
}

/**
 * Wire crash-only signals. No app names, bundle ids, intents or events are
 * written here: just the failure itself, so a user can attach the file to a
 * bug report without leaking what they were working on.
 */
export function installDiagnostics(): void {
  file = join(app.getPath('userData'), 'diagnostics.log')
  if (!existsSync(file)) {
    try {
      writeFileSync(file, `${HEADER}\nversion=${app.getVersion()}\n`, 'utf8')
    } catch {
      file = ''
      return
    }
  }

  process.on('uncaughtException', (error) => {
    appendDiagnostic(`uncaughtException ${describe(error)}`)
  })
  process.on('unhandledRejection', (reason) => {
    appendDiagnostic(`unhandledRejection ${describe(reason)}`)
  })
  app.on('render-process-gone', (_event, _webContents, details) => {
    appendDiagnostic(`render-process-gone reason=${details.reason} exitCode=${details.exitCode}`)
  })
  app.on('child-process-gone', (_event, details) => {
    appendDiagnostic(`child-process-gone type=${details.type} reason=${details.reason} exitCode=${details.exitCode}`)
  })
}
