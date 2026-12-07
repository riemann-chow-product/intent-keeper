import { app } from 'electron'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS } from '../../shared/defaults'
import type { AttentionEvent, Session, Settings } from '../../shared/types'

export { DEFAULT_SETTINGS }

interface Db {
  version: number
  sessions: Session[]
  settings: Settings
}

const MAX_EVENTS = 40000
const KEEP_DAYS = 60

function emptyDb(): Db {
  return { version: 2, sessions: [], settings: { ...DEFAULT_SETTINGS } }
}

/**
 * Everything lives under the app's userData directory.
 *
 * Sessions and settings are small and change rarely, so they stay in one JSON
 * file written atomically. Events are different: a 60-day window can hold tens
 * of thousands of them, and rewriting the whole array every 1.5 seconds was
 * the dominant cost of a session. They now live in an append-only NDJSON log;
 * the only mutable field (dwell `ms`) is kept in a small overrides file, and a
 * compact pass rewrites the log when retention prunes old entries.
 *
 * A hard kill can at worst lose the last two seconds of attention data -- the
 * same guarantee as before.
 */
export class Store {
  private db: Db = emptyDb()
  private log: AttentionEvent[] = []
  private patches: Record<string, number> = {}
  private pending: AttentionEvent[] = []
  private flushTimer: NodeJS.Timeout | null = null
  private file: string
  private eventFile: string
  private patchFile: string
  readonly dataDir: string

  constructor(dir?: string) {
    this.dataDir = dir ?? app.getPath('userData')
    this.file = join(this.dataDir, 'intent-keeper.json')
    this.eventFile = join(this.dataDir, 'events.ndjson')
    this.patchFile = join(this.dataDir, 'event-patches.json')
    this.load()
  }

  private load(): void {
    try {
      if (!existsSync(this.dataDir)) mkdirSync(this.dataDir, { recursive: true })

      let legacyEvents: AttentionEvent[] = []
      if (existsSync(this.file)) {
        const raw = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<Db> & {
          events?: AttentionEvent[]
        }
        this.db = {
          version: 2,
          sessions: raw.sessions ?? [],
          settings: {
            ...DEFAULT_SETTINGS,
            ...(raw.settings ?? {}),
            llm: { ...DEFAULT_SETTINGS.llm, ...(raw.settings?.llm ?? {}) }
          }
        }
        legacyEvents = raw.events ?? []
      }

      if (existsSync(this.eventFile)) {
        const lines = readFileSync(this.eventFile, 'utf8').split('\n')
        for (const line of lines) {
          if (!line.trim()) continue
          try {
            this.log.push(JSON.parse(line) as AttentionEvent)
          } catch {
            // A partially written final line is the only corruption append
            // can cause. Drop it and keep the rest of the log.
          }
        }
      } else if (legacyEvents.length > 0) {
        // First run after upgrading: move events into the new log.
        this.log = legacyEvents
        this.compact()
      }

      if (existsSync(this.patchFile)) {
        const raw = JSON.parse(readFileSync(this.patchFile, 'utf8')) as Record<string, number>
        for (const patch of Object.entries(raw)) {
          const event = this.log.find((e) => e.id === patch[0])
          if (event) event.ms = patch[1]
        }
        this.patches = raw
      }

      this.prune()
      // On upgrade, persist the split layout immediately so a quick quit
      // cannot lose the migrated history before the first debounced write.
      if (legacyEvents.length > 0) this.persist()
    } catch (error) {
      console.error('[store] failed to load, starting fresh', error)
      this.db = emptyDb()
      this.log = []
      this.patches = {}
    }
  }

  private prune(): void {
    const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000
    const sessions = this.db.sessions.filter((s) => (s.endedAt ?? s.startedAt) >= cutoff)
    const keep = new Set(sessions.map((s) => s.id))
    const events = this.log.filter((e) => keep.has(e.sessionId)).slice(-MAX_EVENTS)
    if (events.length !== this.log.length || sessions.length !== this.db.sessions.length) {
      this.db.sessions = sessions
      this.log = events
      this.compact()
    }
  }

  /** Rewrite the append-only log from memory, then drop patches baked into it. */
  private compact(): void {
    try {
      const tmp = `${this.eventFile}.tmp`
      writeFileSync(tmp, this.log.map((event) => JSON.stringify(event)).join('\n') + '\n', 'utf8')
      renameSync(tmp, this.eventFile)
      this.pending = []
      this.patches = {}
      this.writePatches()
    } catch (error) {
      console.error('[store] compaction failed', error)
    }
  }

  private writePatches(): void {
    try {
      const tmp = `${this.patchFile}.tmp`
      writeFileSync(tmp, JSON.stringify(this.patches), 'utf8')
      renameSync(tmp, this.patchFile)
    } catch (error) {
      console.error('[store] patch write failed', error)
    }
  }

  private persist(): void {
    try {
      if (!existsSync(this.dataDir)) mkdirSync(this.dataDir, { recursive: true })
      const tmp = `${this.file}.tmp`
      // No events here: the NDJSON log owns them from version 2 onward.
      writeFileSync(tmp, JSON.stringify(this.db), 'utf8')
      renameSync(tmp, this.file)
      if (this.pending.length > 0) {
        appendFileSync(this.eventFile, this.pending.map((event) => JSON.stringify(event)).join('\n') + '\n', 'utf8')
        this.pending = []
      }
      this.writePatches()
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
    return this.log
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
    this.log.push(event)
    this.pending.push(event)
    if (this.log.length > MAX_EVENTS) {
      this.log.splice(0, this.log.length - MAX_EVENTS)
      this.compact()
      return
    }
    this.schedule()
  }

  eventsFor(sessionId: string): AttentionEvent[] {
    return this.log.filter((e) => e.sessionId === sessionId)
  }

  lastSwitch(sessionId: string): AttentionEvent | undefined {
    for (let i = this.log.length - 1; i >= 0; i--) {
      const event = this.log[i]
      if (event.sessionId !== sessionId) continue
      if (event.type === 'switch') return event
      if (event.type === 'session_end') return undefined
    }
    return undefined
  }

  private patchMs(event: AttentionEvent, at: number): void {
    event.ms = Math.max(0, at - event.at)
    this.patches[event.id] = event.ms
    this.schedule()
  }

  closeLastSwitch(sessionId: string, at: number): void {
    const event = this.lastSwitch(sessionId)
    if (event && event.ms == null) this.patchMs(event, at)
  }

  closeSessionSwitches(sessionId: string, at: number): void {
    for (const event of this.log) {
      if (event.sessionId === sessionId && event.type === 'switch' && event.ms == null) {
        this.patchMs(event, at)
      }
    }
  }
}
