import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS } from '../../shared/defaults'
import type { AttentionEvent, Session, Settings } from '../../shared/types'

export { DEFAULT_SETTINGS }

interface Db {
  version: number
  sessions: Session[]
  events: AttentionEvent[]
  settings: Settings
}

const MAX_EVENTS = 40000
const KEEP_DAYS = 60

function emptyDb(): Db {
  return { version: 1, sessions: [], events: [], settings: { ...DEFAULT_SETTINGS } }
}

/**
 * Everything lives in one JSON file under the app's userData directory.
 * Writes are atomic (tmp + rename) and debounced, so a hard kill can at worst
 * lose the last two seconds of attention data.
 */
export class Store {
  private db: Db = emptyDb()
  private file: string
  private flushTimer: NodeJS.Timeout | null = null
  readonly dataDir: string

  constructor(dir?: string) {
    this.dataDir = dir ?? app.getPath('userData')
    this.file = join(this.dataDir, 'intent-keeper.json')
    this.load()
  }

  private load(): void {
    try {
      if (!existsSync(this.dataDir)) mkdirSync(this.dataDir, { recursive: true })
      if (!existsSync(this.file)) {
        this.persist()
        return
      }
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<Db>
      this.db = {
        version: 1,
        sessions: raw.sessions ?? [],
        events: raw.events ?? [],
        settings: { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}), llm: { ...DEFAULT_SETTINGS.llm, ...(raw.settings?.llm ?? {}) } }
      }
      this.prune()
    } catch (error) {
      console.error('[store] failed to load, starting fresh', error)
      this.db = emptyDb()
    }
  }

  private prune(): void {
    const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000
    this.db.sessions = this.db.sessions.filter((s) => (s.endedAt ?? s.startedAt) >= cutoff)
    const keep = new Set(this.db.sessions.map((s) => s.id))
    this.db.events = this.db.events.filter((e) => keep.has(e.sessionId)).slice(-MAX_EVENTS)
  }

  private persist(): void {
    try {
      if (!existsSync(this.dataDir)) mkdirSync(this.dataDir, { recursive: true })
      const tmp = `${this.file}.tmp`
      writeFileSync(tmp, JSON.stringify(this.db), 'utf8')
      renameSync(tmp, this.file)
    } catch (error) {
      console.error('[store] write failed', error)
    }
  }

  flush(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    this.persist()
  }

  private schedule(): void {
    if (this.flushTimer) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      this.persist()
    }, 1500)
  }

  get settings(): Settings {
    return this.db.settings
  }

  updateSettings(patch: Partial<Settings>): Settings {
    this.db.settings = {
      ...this.db.settings,
      ...patch,
      llm: { ...this.db.settings.llm, ...(patch.llm ?? {}) }
    }
    this.persist()
    return this.db.settings
  }

  get sessions(): Session[] {
    return this.db.sessions
  }

  get events(): AttentionEvent[] {
    return this.db.events
  }

  addSession(session: Session): void {
    this.db.sessions.push(session)
    this.schedule()
  }

  updateSession(id: string, patch: Partial<Session>): Session | undefined {
    const session = this.db.sessions.find((s) => s.id === id)
    if (!session) return undefined
    Object.assign(session, patch)
    this.schedule()
    return session
  }

  addEvent(event: AttentionEvent): void {
    this.db.events.push(event)
    if (this.db.events.length > MAX_EVENTS) this.db.events.splice(0, this.db.events.length - MAX_EVENTS)
    this.schedule()
  }

  eventsFor(sessionId: string): AttentionEvent[] {
    return this.db.events.filter((e) => e.sessionId === sessionId)
  }

  lastSwitch(sessionId: string): AttentionEvent | undefined {
    for (let i = this.db.events.length - 1; i >= 0; i--) {
      const event = this.db.events[i]
      if (event.sessionId !== sessionId) continue
      if (event.type === 'switch') return event
      if (event.type === 'session_end') return undefined
    }
    return undefined
  }

  closeLastSwitch(sessionId: string, at: number): void {
    const event = this.lastSwitch(sessionId)
    if (event && event.ms == null) {
      event.ms = Math.max(0, at - event.at)
      this.schedule()
    }
  }

  closeSessionSwitches(sessionId: string, at: number): void {
    for (const event of this.db.events) {
      if (event.sessionId === sessionId && event.type === 'switch' && event.ms == null) {
        event.ms = Math.max(0, at - event.at)
      }
    }
    this.schedule()
  }
}
