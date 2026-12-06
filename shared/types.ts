/**
 * Shared contract between the Electron main process and the renderer.
 * Everything here is plain data so it can cross the context bridge as-is.
 */

export type Category =
  | 'focus'
  | 'comms'
  | 'social'
  | 'video'
  | 'shopping'
  | 'news'
  | 'reference'
  | 'system'
  | 'unknown'

export type GateAction = 'allow' | 'guard' | 'block'

export type TaskArchetype =
  | 'write'
  | 'code'
  | 'study'
  | 'design'
  | 'meet'
  | 'admin'
  | 'rest'
  | 'generic'

export interface AppInfo {
  name: string
  bundleId: string
  category: Category
  label: string
  /** We know the app but not what inside it was being used. */
  ambiguous?: boolean
}

export interface PolicyRule {
  category: Category
  action: GateAction
  /** Why this category is treated this way for this intent. */
  reason: string
  /** Human readable apps that fall into this category on this machine. */
  apps: string[]
}

export interface GatePolicy {
  archetype: TaskArchetype
  archetypeLabel: string
  summary: string
  rules: PolicyRule[]
  /** Bundle ids the user explicitly wants to keep open. */
  allowApps: string[]
  /** Shown in the gate overlay, second person. */
  guardPrompt: string
  /** Bullet points rendered under "判断依据". */
  rationale: string[]
  recoveryPlan: string[]
  source: 'local' | 'llm'
}

export type SessionEndReason = 'manual' | 'completed' | 'abandoned'

/** One "delay until the end" decision, kept so it can be handed back later. */
export interface DeferredEntry {
  app: string
  bundleId: string
  category: Category
  at: number
  /** Which attempt at this app it was. */
  attempt: number
}

export interface Session {
  id: string
  intent: string
  archetype: TaskArchetype
  startedAt: number
  plannedMs: number
  endedAt?: number
  policy: GatePolicy
  /** Bundle ids allowed for the whole session. */
  allowlist: string[]
  gateShown: number
  delayed: number
  allowedOnce: number
  whitelisted: number
  endReason?: SessionEndReason
  /** Everything the user postponed, in the order it happened. */
  deferred?: DeferredEntry[]
  /** Wall clock of the pause in progress, cleared on resume. */
  pausedAt?: number
  /** Total paused time accumulated so far. */
  pausedMs?: number
  /** User corrections to the classifier, keyed by bundle id or app name. */
  overrides?: Record<string, 'intent' | 'out'>
}

export type EventType =
  | 'session_start'
  | 'session_end'
  | 'switch'
  | 'gate_shown'
  | 'gate_delay'
  | 'gate_allow'
  | 'gate_whitelist'
  | 'idle_start'
  | 'idle_end'
  | 'pause_start'
  | 'pause_end'

export interface AttentionEvent {
  id: string
  sessionId: string
  at: number
  type: EventType
  app?: string
  bundleId?: string
  category?: Category
  /** True when the app was inside the declared intent. */
  inIntent?: boolean
  /** Dwell time for `switch` events, filled when the user leaves the app. */
  ms?: number
  note?: string
}

export interface InterruptSource {
  app: string
  bundleId: string
  category: Category
  count: number
  ms: number
}

export interface TimelineSegment {
  start: number
  end: number
  app: string
  category: Category
  inIntent: boolean
}

/** Deferred entries collapsed per app, ready to be handed back. */
export interface DeferredGroup {
  app: string
  bundleId: string
  category: Category
  count: number
  lastAt: number
}

/** One app's verdict in a single session, as currently understood. */
export interface AppVerdict {
  app: string
  bundleId: string
  category: Category
  ms: number
  visits: number
  inIntent: boolean
  ambiguous?: boolean
  /** True when the user overruled the category table for this app. */
  corrected?: boolean
}

export interface Insight {
  title: string
  body: string
  tone: 'good' | 'warn' | 'info'
}

export interface RecoveryPlan {
  title: string
  minutes: number
  /** What in this session shaped the plan. */
  reason?: string
  steps: string[]
}

export interface Report {
  sessionId: string
  intent: string
  archetype: TaskArchetype
  archetypeLabel: string
  startedAt: number
  endedAt: number
  plannedMs: number
  totalMs: number
  /** Browser time counted as reference but impossible to attribute to a site. */
  ambiguousMs: number
  /** Time inside the session that was paused and therefore not judged. */
  pausedMs: number
  inIntentMs: number
  outIntentMs: number
  consistency: number
  switches: number
  avgDwellMs: number
  longestStreakMs: number
  gateShown: number
  delayed: number
  allowedOnce: number
  whitelisted: number
  score: number
  topInterrupters: InterruptSource[]
  apps: AppVerdict[]
  deferred: DeferredGroup[]
  timeline: TimelineSegment[]
  insights: Insight[]
  recovery: RecoveryPlan
}

export interface SessionSummary {
  id: string
  intent: string
  archetypeLabel: string
  startedAt: number
  endedAt?: number
  plannedMs: number
  consistency: number
  gateShown: number
  active: boolean
}

export interface LedgerDay {
  date: string
  label: string
  inIntentMs: number
  outIntentMs: number
  sessions: number
  consistency: number
}

export interface LedgerApp {
  app: string
  bundleId: string
  category: Category
  ms: number
  outMs: number
  visits: number
  kind: 'invest' | 'harvest' | 'recover'
  ambiguous?: boolean
}

export interface HourBucket {
  hour: number
  inMs: number
  outMs: number
}

export interface AttentionDebt {
  hour: number
  outMs: number
  topApp: string
}

export interface Ledger {
  days: LedgerDay[]
  apps: LedgerApp[]
  hours: HourBucket[]
  totalMs: number
  inIntentMs: number
  outIntentMs: number
  consistency: number
  sessions: number
  debt: AttentionDebt[]
  weekLabel: string
}

export interface LlmSettings {
  enabled: boolean
  baseUrl: string
  apiKey: string
  model: string
}

export interface Settings {
  monitoring: boolean
  gateEnabled: boolean
  overlayAutoDismissSec: number
  launchAtLogin: boolean
  notifyOnEnd: boolean
  llm: LlmSettings
  /** Apps that are always fine, never gated. */
  globalAllowlist: string[]
}

export interface LiveState {
  /** Currently focused external app, as observed by the monitor. */
  frontApp?: AppInfo
  switches: number
  gateShown: number
  remainingMs: number
  elapsedMs: number
  paused: boolean
  pausedUntil?: number
  pausedMs: number
  /** A meeting app is frontmost, so the gate is silent but still watching. */
  quiet: boolean
  inIntentMs: number
  outIntentMs: number
  recent: Array<{
    at: number
    app: string
    category: Category
    inIntent: boolean
    gated: boolean
  }>
}

export interface AppState {
  session: Session | null
  live: LiveState | null
  settings: Settings
  today: {
    sessions: number
    inIntentMs: number
    consistency: number
  }
  history: SessionSummary[]
  monitor: { active: boolean; frontApp?: string; idle: boolean }
  dataDir?: string
}

export interface GatePayload {
  app: string
  bundleId: string
  category: Category
  intent: string
  archetypeLabel: string
  attempt: number
  prompt: string
  /** `block` = the policy says this is never part of the intent. */
  severity: 'guard' | 'block'
  autoDismissSec: number
  remainingMs: number
}

export interface GateResponse {
  action: 'delay' | 'allow' | 'whitelist' | 'end'
}

export interface IkApi {
  getState(): Promise<AppState>
  previewPolicy(intent: string, minutes: number): Promise<GatePolicy>
  startSession(intent: string, minutes: number): Promise<AppState>
  endSession(reason: SessionEndReason): Promise<{ report: Report; state: AppState }>
  getReport(sessionId: string): Promise<Report | null>
  getLedger(): Promise<Ledger>
  updateSettings(patch: Partial<Settings>): Promise<Settings>
  respondGate(res: GateResponse): void
  pauseSession(minutes: number): Promise<AppState>
  resumeSession(): Promise<AppState>
  setVerdict(sessionId: string, bundleId: string, verdict: 'intent' | 'out'): Promise<Report>
  openApp(bundleId: string, name?: string): Promise<boolean>
  openMain(): void
  quit(): void
  onState(cb: (state: AppState) => void): () => void
  onGate(cb: (payload: GatePayload) => void): () => void
  onGateClose(cb: () => void): () => void
  onRoute(cb: (route: string) => void): () => void
}
