import { execFile } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { promisify } from 'node:util'

const run = promisify(execFile)

interface FrontApp {
  asn: string
  name: string
  bundleId: string
}

/**
 * Reads the frontmost application without asking for any accessibility
 * permission: `lsappinfo` is part of macOS Launch Services and exposes the
 * front ASN plus its display name and bundle id.
 *
 * Polling at 1.2s is enough for attention accounting and costs almost nothing
 * (two short-lived processes per change, one per tick).
 */
export class FocusMonitor extends EventEmitter {
  private timer: NodeJS.Timeout | null = null
  private idleTimer: NodeJS.Timeout | null = null
  private cache = new Map<string, { name: string; bundleId: string }>()
  private current: FrontApp | null = null
  private lastAsn = ''
  private _idle = false
  private _running = false
  private misses = 0

  get running(): boolean {
    return this._running
  }

  get idle(): boolean {
    return this._idle
  }

  get front(): FrontApp | null {
    return this.current
  }

  start(): void {
    if (this._running) return
    this._running = true
    this.timer = setInterval(() => void this.tick(), 1200)
    this.idleTimer = setInterval(() => void this.checkIdle(), 15000)
    void this.tick()
    void this.checkIdle()
  }

  stop(): void {
    this._running = false
    if (this.timer) clearInterval(this.timer)
    if (this.idleTimer) clearInterval(this.idleTimer)
    this.timer = null
    this.idleTimer = null
  }

  private async tick(): Promise<void> {
    if (process.platform !== 'darwin') return
    try {
      const { stdout } = await run('lsappinfo', ['front'], { timeout: 1500 })
      const asn = stdout.trim().replace(/:$/, '')
      if (!asn) return
      if (asn === this.lastAsn) {
        this.misses = 0
        return
      }
      let meta = this.cache.get(asn)
      if (!meta) {
        const [nameRes, bundleRes] = await Promise.all([
          run('lsappinfo', ['info', '-only', 'name', asn], { timeout: 1500 }).catch(() => ({ stdout: '' })),
          run('lsappinfo', ['info', '-only', 'bundleID', asn], { timeout: 1500 }).catch(() => ({ stdout: '' }))
        ])
        const name = /"LSDisplayName"="(.*)"/.exec(nameRes.stdout)?.[1] ?? ''
        const bundleId = /"CFBundleIdentifier"="(.*)"/.exec(bundleRes.stdout)?.[1] ?? ''
        meta = { name, bundleId }
        this.cache.set(asn, meta)
        if (this.cache.size > 200) this.cache.clear()
      }
      if (!meta.name && !meta.bundleId) return
      this.lastAsn = asn
      this.misses = 0
      this.current = { asn, name: meta.name, bundleId: meta.bundleId }
      this.emit('focus', this.current)
    } catch (error) {
      this.misses += 1
      if (this.misses === 5) console.warn('[monitor] lsappinfo failing repeatedly', error)
    }
  }

  /** HIDIdleTime is in nanoseconds and reflects real user input, not app focus. */
  private async checkIdle(): Promise<void> {
    if (process.platform !== 'darwin') return
    try {
      const { stdout } = await run('ioreg', ['-c', 'IOHIDSystem', '-d', '1'], { timeout: 2000 })
      const match = /"HIDIdleTime"\s*=\s*(\d+)/.exec(stdout)
      if (!match) return
      const idleMs = Number(match[1]) / 1e6
      const idle = idleMs > 90_000
      if (idle !== this._idle) {
        this._idle = idle
        this.emit('idle', idle)
        if (!idle && this.current) this.emit('focus', this.current)
      }
    } catch {
      // ioreg is optional; ignore failures
    }
  }

  /** Used by the gate to return the user to where they were. */
  async reactivate(bundleId: string, name: string): Promise<boolean> {
    if (!bundleId && !name) return false
    try {
      if (bundleId) {
        await run('open', ['-b', bundleId], { timeout: 3000 })
        return true
      }
      await run('open', ['-a', name], { timeout: 3000 })
      return true
    } catch {
      try {
        await run('open', ['-a', name], { timeout: 3000 })
        return true
      } catch {
        return false
      }
    }
  }
}
