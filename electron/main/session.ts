import { randomUUID } from 'node:crypto'
import { clampMinutes } from '../../shared/duration'
import type {
  AppInfo,
  AppState,
  AttentionEvent,
  Category,
  GateAction,
  GatePayload,
  GateResponse,
  Ledger,
  Report,
  Session,
  SessionEndReason,
  SessionSummary
} from '../../shared/types'
import { describeApp, isAllowlisted, isMeetingApp, isSelf } from './catalog'
import { buildLedger, buildReport } from './report'
import type { FocusMonitor } from './monitor'
import type { Store } from './store'

type Broadcaster = (state: AppState) => void

interface GateWindow {
  payload: GatePayload
  surface: 'nudge' | 'overlay'
  timer: NodeJS.Timeout
}

/** How long the light-weight nudge waits before it counts as a delay. */
const NUDGE_SECONDS = 8

/**
 * Owns the session lifecycle and every gate decision.
 *
 * Rules of the house:
 *  - never hard-block. The gate always ends with a choice, and the cheapest
 *    choice (delay) is the default one.
 *  - never gate our own windows, otherwise the overlay gates itself forever.
 *  - when the user delays, put them back where they were: removing the
 *    distraction is half the intervention.
 */
export class SessionController {
  current: Session | null = null
  private lastExternal: AppInfo | null = null
  private lastSafe: AppInfo | null = null
  private tempAllow = new Map<string, number>()
  private attempts = new Map<string, number>()
  private lastGate = { at: 0, bundleId: '' }
  private gate: GateWindow | null = null
  private ticker: NodeJS.Timeout | null = null
  private idle = false
  private pausedUntil = 0
  private quiet = false

  get gateSurface(): 'nudge' | 'overlay' | null {
    return this.gate?.surface ?? null
  }

  constructor(
    private store: Store,
    private monitor: FocusMonitor,
    private broadcast: Broadcaster,
    private showGate: (payload: GatePayload) => void,
    private hideGate: () => void,
    private showNudge: (payload: GatePayload) => void,
    private hideNudge: () => void,
    private notify: (title: string, body: string) => void
  ) {}

  init(): void {
    // A session that was running when the app was killed should not stay open.
    for (const session of this.store.sessions) {
      if (session.endedAt) continue
      const events = this.store.eventsFor(session.id)
      const lastAt = events.length ? events[events.length - 1].at : session.startedAt
      const endedAt = Math.min(
        Date.now(),
        Math.max(lastAt, session.startedAt + 60_000)
      )
      this.store.closeSessionSwitches(session.id, endedAt)
      this.store.updateSession(session.id, { endedAt, endReason: 'abandoned' })
    }
    this.store.flush()
  }

  start(intent: string, minutes: number, policy: Session['policy']): Session {
    if (this.current) this.end('abandoned')
    const session: Session = {
      id: randomUUID(),
      intent: intent.trim(),
      archetype: policy.archetype,
      startedAt: Date.now(),
      plannedMs: clampMinutes(minutes) * 60_000,
      policy,
      allowlist: [...policy.allowApps],
      gateShown: 0,
      delayed: 0,
      allowedOnce: 0,
      whitelisted: 0,
      deferred: [],
      pausedMs: 0
    }
    this.current = session
    this.store.addSession(session)
    this.store.addEvent(this.event(session.id, 'session_start', {}))
    this.tempAllow.clear()
    this.attempts.clear()
    this.quiet = false
    this.lastGate = { at: 0, bundleId: '' }
    this.lastSafe = null
    this.startTicker()
    this.broadcast(this.snapshot())
    return session
  }

  end(reason: SessionEndReason): Report | null {
    const session = this.current
    if (!session) return null
    const now = Date.now()
    if (session.pausedAt) {
      session.pausedMs = (session.pausedMs ?? 0) + Math.max(0, now - session.pausedAt)
      session.pausedAt = undefined
      this.pausedUntil = 0
      this.store.updateSession(session.id, { pausedAt: undefined, pausedMs: session.pausedMs })
    }
    this.store.closeSessionSwitches(session.id, now)
    this.store.updateSession(session.id, { endedAt: now, endReason: reason })
    this.store.addEvent(this.event(session.id, 'session_end', { note: reason }))
    this.current = null
    this.quiet = false
    this.stopTicker()
    if (this.gate) {
      clearTimeout(this.gate.timer)
      this.gate = null
      this.hideGate()
      this.hideNudge()
    }
    this.store.flush()

    const report = buildReport({ ...session, endedAt: now, endReason: reason }, this.store.eventsFor(session.id), now)
    this.broadcast(this.snapshot())
    if (this.store.settings.notifyOnEnd) {
      const title = reason === 'completed' ? '守门结束' : '已提前结束守门'
      const waiting = report.deferred.length
      const body = `意图一致性 ${Math.round(report.consistency * 100)}%，触发守门 ${report.gateShown} 次。${
        waiting > 0 ? `${waiting} 个入口被延迟，报告里可以打开。` : '报告已生成。'
      }`
      this.notify(title, body)
    }
    return report
  }

  handleFocus(raw: { name: string; bundleId: string }): void {
    if (!raw.bundleId && !raw.name) return
    if (isSelf(raw.bundleId, raw.name)) return
    const app = describeApp(raw.bundleId, raw.name)
    this.lastExternal = app

    const session = this.current
    if (!session) {
      this.broadcast(this.snapshot())
      return
    }
    if (this.idle) return

    // A call is the one place where an interruption costs more than the switch
    // itself. Stay silent, but keep watching so the report stays honest.
    const meeting = isMeetingApp(app.bundleId, app.name)
    if (meeting !== this.quiet) {
      this.quiet = meeting
      if (meeting) {
        this.store.closeLastSwitch(session.id, Date.now())
        if (this.gate) {
          clearTimeout(this.gate.timer)
          this.gate = null
          this.hideGate()
          this.hideNudge()
        }
      }
    }
    if (meeting) {
      this.broadcast(this.snapshot())
      return
    }

    if (session.pausedAt) {
      // Paused means paused: no gate, and no switch accounting either, because
      // a break is not an intent violation.
      this.broadcast(this.snapshot())
      return
    }

    const now = Date.now()
    const decision = this.decide(app)
    const last = this.store.lastSwitch(session.id)
    const sameAppRecently = last && last.bundleId === app.bundleId && now - last.at < 3000
    if (!sameAppRecently) {
      this.store.closeLastSwitch(session.id, now)
      this.store.addEvent(
        this.event(session.id, 'switch', {
          app: app.name,
          bundleId: app.bundleId,
          category: app.category,
          inIntent: decision === 'allow'
        })
      )
    }
    if (decision === 'allow') this.lastSafe = app
    if (decision !== 'allow' && this.store.settings.gateEnabled) {
      this.openGate(app, decision)
    }
    this.broadcast(this.snapshot())
  }

  pause(minutes: number): void {
    const session = this.current
    if (!session || session.pausedAt) return
    const now = Date.now()
    this.store.closeLastSwitch(session.id, now)
    if (this.gate) {
      clearTimeout(this.gate.timer)
      this.gate = null
      this.hideGate()
      this.hideNudge()
    }
    const ms = Math.max(1, Math.round(minutes)) * 60_000
    this.pausedUntil = now + ms
    session.pausedAt = now
    this.store.updateSession(session.id, { pausedAt: now })
    this.store.addEvent(this.event(session.id, 'pause_start', { note: `${Math.round(minutes)} min` }))
    this.broadcast(this.snapshot())
  }

  resume(): void {
    const session = this.current
    if (!session || !session.pausedAt) return
    const now = Date.now()
    const pausedMs = (session.pausedMs ?? 0) + Math.max(0, now - session.pausedAt)
    session.pausedAt = undefined
    session.pausedMs = pausedMs
    this.pausedUntil = 0
    this.store.updateSession(session.id, { pausedAt: undefined, pausedMs })
    this.store.addEvent(this.event(session.id, 'pause_end', {}))
    this.broadcast(this.snapshot())
  }

  /** Wall clock spent paused, including a pause that is still running. */
  private pausedTotal(session: Session, now = Date.now()): number {
    return (session.pausedMs ?? 0) + (session.pausedAt ? Math.max(0, now - session.pausedAt) : 0)
  }

  /** Judged time: wall clock minus pauses. */
  private elapsedOf(session: Session, now = Date.now()): number {
    return Math.max(0, now - session.startedAt - this.pausedTotal(session, now))
  }

  respondGate(response: GateResponse): void {
    const gate = this.gate
    if (!gate) return
    clearTimeout(gate.timer)
    this.gate = null
    this.hideGate()
    this.hideNudge()

    const session = this.current
    if (!session) return
    const now = Date.now()
    const { bundleId, app } = gate.payload

    if (response.action === 'end') {
      this.end('manual')
      return
    }

    if (response.action === 'delay') {
      session.delayed += 1
      // Keep the entry so the report can hand it back after the session: the
      // promise is "deferred", not "deleted".
      const deferred = session.deferred ?? []
      deferred.push({
        app: gate.payload.app,
        bundleId,
        category: gate.payload.category,
        at: now,
        attempt: gate.payload.attempt
      })
      session.deferred = deferred
      this.store.addEvent(
        this.event(session.id, 'gate_delay', {
          app,
          bundleId,
          category: gate.payload.category,
          inIntent: false,
          note: `attempt ${gate.payload.attempt}`
        })
      )
      this.tempAllow.delete(bundleId)
      // Put the user back where they were; removing the distraction is half the job.
      const target = this.lastSafe
      if (target && target.bundleId !== bundleId) {
        void this.monitor.reactivate(target.bundleId, target.name)
      }
    } else if (response.action === 'allow') {
      session.allowedOnce += 1
      this.tempAllow.set(bundleId, now + 5 * 60_000)
      this.store.addEvent(
        this.event(session.id, 'gate_allow', {
          app,
          bundleId,
          category: gate.payload.category,
          inIntent: false
        })
      )
    } else if (response.action === 'whitelist') {
      session.whitelisted += 1
      if (!session.allowlist.includes(bundleId)) session.allowlist.push(bundleId)
      this.store.addEvent(
        this.event(session.id, 'gate_whitelist', {
          app,
          bundleId,
          category: gate.payload.category,
          inIntent: true
        })
      )
    }

    this.store.updateSession(session.id, {
      delayed: session.delayed,
      allowedOnce: session.allowedOnce,
      whitelisted: session.whitelisted,
      allowlist: session.allowlist,
      deferred: session.deferred ?? []
    })
    this.broadcast(this.snapshot())
  }

  setIdle(idle: boolean): void {
    if (this.idle === idle) return
    this.idle = idle
    if (!this.current) return
    if (idle) {
      this.store.closeLastSwitch(this.current.id, Date.now())
      this.store.addEvent(this.event(this.current.id, 'idle_start', {}))
    } else {
      this.store.addEvent(this.event(this.current.id, 'idle_end', {}))
    }
    this.broadcast(this.snapshot())
  }

  getReport(sessionId: string): Report | null {
    const session = this.store.sessions.find((s) => s.id === sessionId)
    if (!session) return null
    return buildReport(session, this.store.eventsFor(session.id))
  }

  getLedger(): Ledger {
    return buildLedger(this.store.sessions, this.store.events)
  }

  /** The user overrules the category table for one app in one session. */
  setVerdict(sessionId: string, bundleId: string, verdict: 'intent' | 'out'): Report | null {
    const session = this.store.sessions.find((s) => s.id === sessionId)
    if (!session || !bundleId) return null
    const overrides = { ...(session.overrides ?? {}), [bundleId]: verdict }
    this.store.updateSession(sessionId, { overrides })
    if (this.current?.id === sessionId) this.current.overrides = overrides
    this.broadcast(this.snapshot())
    return this.getReport(sessionId)
  }

  private decide(app: AppInfo): GateAction {
    const session = this.current
    if (!session) return 'allow'
    if (isAllowlisted(this.store.settings.globalAllowlist, app)) return 'allow'
    if (isAllowlisted(session.allowlist, app)) return 'allow'
    const until = this.tempAllow.get(app.bundleId)
    if (until && until > Date.now()) return 'allow'
    if (app.category === 'system') return 'allow'
    const rule = session.policy.rules.find((r) => r.category === app.category)
    if (!rule) return 'guard'
    return rule.action
  }

  private openGate(app: AppInfo, action: GateAction): void {
    const session = this.current
    if (!session || this.quiet) return
    const now = Date.now()
    if (this.gate && this.gate.payload.bundleId === app.bundleId) {
      // The user clicked back into the distraction: bring the same surface back.
      if (this.gate.surface === 'nudge') this.showNudge(this.gate.payload)
      else this.showGate(this.gate.payload)
      return
    }
    if (this.lastGate.bundleId === app.bundleId && now - this.lastGate.at < 8000) return
    if (this.gate) {
      // A new app triggered while a card was still up: retire the old one so its
      // timer cannot answer the new question on the user's behalf.
      clearTimeout(this.gate.timer)
      this.gate = null
      this.hideGate()
      this.hideNudge()
    }

    this.lastGate = { at: now, bundleId: app.bundleId }
    const attempt = (this.attempts.get(app.bundleId) ?? 0) + 1
    this.attempts.set(app.bundleId, attempt)
    session.gateShown += 1
    this.store.updateSession(session.id, { gateShown: session.gateShown })
    this.store.addEvent(
      this.event(session.id, 'gate_shown', {
        app: app.name,
        bundleId: app.bundleId,
        category: app.category,
        inIntent: false,
        note: action
      })
    )

    const prompt =
      attempt >= 3
        ? `这是第 ${attempt} 次了。${session.policy.guardPrompt}`
        : session.policy.guardPrompt

    const payload: GatePayload = {
      app: app.name,
      bundleId: app.bundleId,
      category: app.category,
      intent: session.intent,
      archetypeLabel: session.policy.archetypeLabel,
      attempt,
      prompt,
      severity: action === 'block' ? 'block' : 'guard',
      autoDismissSec:
        action === 'block' ? this.store.settings.overlayAutoDismissSec : NUDGE_SECONDS,
      remainingMs: Math.max(0, session.plannedMs - this.elapsedOf(session, now))
    }
    // A suspicion gets a question that costs nothing; a violation gets the
    // full card. Same decision path, different price for the user.
    const surface = action === 'block' ? 'overlay' : 'nudge'
    this.gate = {
      payload,
      surface,
      timer: setTimeout(() => this.respondGate({ action: 'delay' }), payload.autoDismissSec * 1000)
    }
    if (surface === 'nudge') this.showNudge(payload)
    else this.showGate(payload)
  }

  private event(
    sessionId: string,
    type: AttentionEvent['type'],
    extra: Partial<AttentionEvent>
  ): AttentionEvent {
    return { id: randomUUID(), sessionId, at: Date.now(), type, ...extra }
  }

  private startTicker(): void {
    this.stopTicker()
    this.ticker = setInterval(() => {
      const session = this.current
      if (!session) return
      const now = Date.now()
      if (session.pausedAt && now >= this.pausedUntil) this.resume()
      if (this.elapsedOf(session, now) >= session.plannedMs) {
        this.end('completed')
        return
      }
      this.broadcast(this.snapshot())
    }, 1000)
  }

  private stopTicker(): void {
    if (this.ticker) clearInterval(this.ticker)
    this.ticker = null
  }

  private sum(events: AttentionEvent[]): { inIntentMs: number; outIntentMs: number; switches: number } {
    let inIntentMs = 0
    let outIntentMs = 0
    let switches = 0
    const now = Date.now()
    for (const event of events) {
      if (event.type !== 'switch') continue
      switches += 1
      const ms = event.ms ?? Math.max(0, now - event.at)
      if (event.inIntent) inIntentMs += ms
      else outIntentMs += ms
    }
    return { inIntentMs, outIntentMs, switches }
  }

  snapshot(): AppState {
    const session = this.current
    const now = Date.now()
    const settings = this.store.settings
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)

    const todaySessions = this.store.sessions.filter((s) => s.startedAt >= todayStart.getTime())
    let todayIn = 0
    let todayAll = 0
    for (const s of todaySessions) {
      const report = buildReport(s, this.store.eventsFor(s.id))
      todayIn += report.inIntentMs
      todayAll += report.inIntentMs + report.outIntentMs
    }

    const history: SessionSummary[] = [...this.store.sessions]
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 8)
      .map((s) => {
        const report = buildReport(s, this.store.eventsFor(s.id))
        return {
          id: s.id,
          intent: s.intent,
          archetypeLabel: s.policy.archetypeLabel,
          startedAt: s.startedAt,
          endedAt: s.endedAt,
          plannedMs: s.plannedMs,
          consistency: report.consistency,
          gateShown: s.gateShown,
          active: !s.endedAt
        }
      })

    let live: AppState['live'] = null
    if (session) {
      const events = this.store.eventsFor(session.id)
      const sums = this.sum(events)
      const recent = events
        .filter((e) => e.type === 'switch')
        .slice(-6)
        .reverse()
        .map((e) => ({
          at: e.at,
          app: e.app ?? '未知',
          category: (e.category ?? 'unknown') as Category,
          inIntent: Boolean(e.inIntent),
          gated: !e.inIntent
        }))
      live = {
        frontApp: this.lastExternal ?? undefined,
        switches: sums.switches,
        gateShown: session.gateShown,
        remainingMs: Math.max(0, session.plannedMs - this.elapsedOf(session, now)),
        elapsedMs: this.elapsedOf(session, now),
        paused: Boolean(session.pausedAt),
        pausedUntil: this.pausedUntil || undefined,
        pausedMs: this.pausedTotal(session, now),
        quiet: this.quiet,
        inIntentMs: sums.inIntentMs,
        outIntentMs: sums.outIntentMs,
        recent
      }
    }

    return {
      session,
      live,
      settings,
      today: {
        sessions: todaySessions.length,
        inIntentMs: todayIn,
        consistency: todayAll > 0 ? todayIn / todayAll : 0
      },
      history,
      monitor: {
        active: settings.monitoring && this.monitor.running,
        frontApp: this.lastExternal?.name,
        idle: this.idle
      },
      dataDir: this.store.dataDir
    }
  }
}
