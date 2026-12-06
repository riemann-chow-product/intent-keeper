import type {
  AppState,
  AttentionEvent,
  Category,
  DeferredEntry,
  GatePayload,
  IkApi,
  Ledger,
  Report,
  Session,
  Settings
} from '@shared/types'
import { buildPolicy } from '../../electron/main/policy'
import { buildLedger, buildReport } from '../../electron/main/report'
import { DEFAULT_SETTINGS } from '@shared/defaults'

/**
 * A browser-friendly stand-in for the real preload API.
 *
 * The demo data is produced by the *real* policy and report engine, so what you
 * see in a mock screenshot is what the app will compute from real events.
 */

const MIN = 60_000
const NOW = Date.now()

interface Seg {
  app: string
  bundleId: string
  category: Category
  minutes: number
  inIntent: boolean
  gates?: number
}

interface Built {
  session: Session
  events: AttentionEvent[]
}

function build(intent: string, minutes: number, endedAt: number, segs: Seg[], gateStats?: {
  delayed: number
  allowed: number
  whitelisted: number
}): Built {
  const totalMin = segs.reduce((sum, s) => sum + s.minutes, 0) + 2
  const startedAt = endedAt - totalMin * MIN
  const policy = buildPolicy(intent, minutes)
  const session: Session = {
    id: `demo-${Math.round(startedAt / 1000)}`,
    intent,
    archetype: policy.archetype,
    startedAt,
    plannedMs: minutes * MIN,
    endedAt,
    policy,
    allowlist: [],
    gateShown: segs.reduce((sum, s) => sum + (s.gates ?? 0), 0),
    delayed: gateStats?.delayed ?? 0,
    allowedOnce: gateStats?.allowed ?? 0,
    whitelisted: gateStats?.whitelisted ?? 0,
    endReason: 'manual'
  }
  const events: AttentionEvent[] = [
    { id: `${session.id}-start`, sessionId: session.id, at: startedAt, type: 'session_start' }
  ]
  const deferred: DeferredEntry[] = []
  let cursor = startedAt + 30_000
  for (const [index, seg] of segs.entries()) {
    events.push({
      id: `${session.id}-s${index}`,
      sessionId: session.id,
      at: cursor,
      type: 'switch',
      app: seg.app,
      bundleId: seg.bundleId,
      category: seg.category,
      inIntent: seg.inIntent,
      ms: seg.minutes * MIN
    })
    if (seg.gates) {
      events.push({
        id: `${session.id}-g${index}`,
        sessionId: session.id,
        at: cursor + 20_000,
        type: 'gate_shown',
        app: seg.app,
        bundleId: seg.bundleId,
        category: seg.category,
        inIntent: false
      })
      // Demo data: the gate was answered with "delay", so it lands in the
      // hand-back list exactly like a real session would.
      if (!seg.inIntent) {
        deferred.push({
          app: seg.app,
          bundleId: seg.bundleId,
          category: seg.category,
          at: cursor + 25_000,
          attempt: 1
        })
      }
    }
    cursor += seg.minutes * MIN
  }
  events.push({ id: `${session.id}-end`, sessionId: session.id, at: endedAt, type: 'session_end' })
  session.deferred = deferred
  return { session, events }
}

const FOCUS_APPS: Array<[string, string, Category]> = [
  ['Cursor', 'com.todesktop.230313mzl4w4u92', 'focus'],
  ['终端', 'com.apple.Terminal', 'focus'],
  ['备忘录', 'com.apple.Notes', 'focus'],
  ['Figma', 'com.figma.Desktop', 'focus']
]

const OUT_APPS: Array<[string, string, Category]> = [
  ['微信', 'com.tencent.xinWeChat', 'comms'],
  ['飞书', 'com.bytedance.lark', 'comms'],
  ['哔哩哔哩', 'tv.danmaku.bili', 'video'],
  ['小红书', 'com.xingin.discover', 'social'],
  ['淘宝', 'com.taobao.taobao4mac', 'shopping'],
  ['Safari', 'com.apple.Safari', 'reference']
]

function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

function synth(intent: string, minutes: number, endedAt: number, seed: number): Built {
  const rand = seeded(seed)
  const segs: Seg[] = []
  let remaining = minutes - 3
  let index = 0
  while (remaining > 4) {
    const focus = FOCUS_APPS[Math.floor(rand() * FOCUS_APPS.length)]
    const focusMin = Math.min(remaining, 7 + Math.round(rand() * 14))
    segs.push({ app: focus[0], bundleId: focus[1], category: focus[2], minutes: focusMin, inIntent: true })
    remaining -= focusMin
    if (remaining < 8) break
    if (rand() > 0.42) {
      const out = OUT_APPS[Math.floor(rand() * OUT_APPS.length)]
      const outMin = Math.min(remaining, 1 + Math.round(rand() * 4))
      segs.push({
        app: out[0],
        bundleId: out[1],
        category: out[2],
        minutes: outMin,
        inIntent: out[2] === 'reference',
        gates: out[2] === 'reference' ? 0 : 1
      })
      remaining -= outMin
    }
    index += 1
    if (index > 12) break
  }
  const delayed = segs.filter((s) => s.gates && s.category !== 'reference').length - 1
  return build(intent, minutes, endedAt, segs, {
    delayed: Math.max(0, delayed),
    allowed: 1,
    whitelisted: 0
  })
}

const HERO_SEGS: Seg[] = [
  { app: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92', category: 'focus', minutes: 18, inIntent: true },
  { app: '微信', bundleId: 'com.tencent.xinWeChat', category: 'comms', minutes: 2.5, inIntent: false, gates: 1 },
  { app: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92', category: 'focus', minutes: 7, inIntent: true },
  { app: '飞书', bundleId: 'com.bytedance.lark', category: 'comms', minutes: 1.8, inIntent: false, gates: 1 },
  { app: 'Safari', bundleId: 'com.apple.Safari', category: 'reference', minutes: 6, inIntent: true },
  { app: '哔哩哔哩', bundleId: 'tv.danmaku.bili', category: 'video', minutes: 3.5, inIntent: false, gates: 1 },
  { app: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92', category: 'focus', minutes: 11, inIntent: true },
  { app: '小红书', bundleId: 'com.xingin.discover', category: 'social', minutes: 4.2, inIntent: false, gates: 1 },
  { app: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92', category: 'focus', minutes: 9, inIntent: true },
  { app: '微信', bundleId: 'com.tencent.xinWeChat', category: 'comms', minutes: 1.2, inIntent: false, gates: 1 },
  { app: '终端', bundleId: 'com.apple.Terminal', category: 'focus', minutes: 4, inIntent: true },
  { app: '微信', bundleId: 'com.tencent.xinWeChat', category: 'comms', minutes: 1.6, inIntent: false, gates: 1 },
  { app: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92', category: 'focus', minutes: 6.5, inIntent: true },
  { app: 'Safari', bundleId: 'com.apple.Safari', category: 'reference', minutes: 2.7, inIntent: true },
  { app: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92', category: 'focus', minutes: 8, inIntent: true },
  { app: '微信', bundleId: 'com.tencent.xinWeChat', category: 'comms', minutes: 1.5, inIntent: false, gates: 1 }
]

const HERO_INTENT = '接下来 90 分钟写完《意图守门员》的产品方案初稿'
const hero = build(HERO_INTENT, 90, NOW - 6 * MIN, HERO_SEGS, { delayed: 4, allowed: 1, whitelisted: 0 })

const DAY_INTENTS: Array<{ intent: string; minutes: number }> = [
  { intent: '写完《意图守门员》的产品方案初稿', minutes: 90 },
  { intent: '重构同步模块并补上重试逻辑', minutes: 75 },
  { intent: '读《深度工作》第三章并做笔记', minutes: 60 },
  { intent: '对齐 Q1 路线图，整理会议结论', minutes: 45 },
  { intent: '回复邮件、处理报销', minutes: 40 },
  { intent: '做一版守门覆盖层的视觉稿', minutes: 70 },
  { intent: '准备周五的技术分享大纲', minutes: 55 },
  { intent: '看两篇注意力相关的论文', minutes: 80 },
  { intent: '写周报并整理下周排期', minutes: 35 }
]

const allBuilt: Built[] = [hero]
let seed = 7
for (let dayOffset = 6; dayOffset >= 0; dayOffset--) {
  const count = [1, 2, 1, 0, 2, 3, 2][6 - dayOffset] ?? 1
  for (let i = 0; i < count; i++) {
    const spec = DAY_INTENTS[(dayOffset * 2 + i) % DAY_INTENTS.length]
    const end = NOW - dayOffset * 86400_000 - (4 + i * 3) * 60 * MIN - 2 * 60 * MIN
    seed += 13
    allBuilt.push(synth(spec.intent, spec.minutes, end, seed))
  }
}

const allSessions = allBuilt.map((b) => b.session)
const allEvents = allBuilt.flatMap((b) => b.events)

const activeSession: Session = {
  id: 'demo-active',
  intent: '接下来 90 分钟写完守门策略的判定逻辑',
  archetype: 'code',
  startedAt: NOW - 41 * MIN,
  plannedMs: 90 * MIN,
  policy: buildPolicy('接下来 90 分钟写完守门策略的判定逻辑', 90),
  allowlist: [],
  gateShown: 3,
  delayed: 2,
  allowedOnce: 1,
  whitelisted: 0
}

const activeEvents: AttentionEvent[] = [
  { id: 'a0', sessionId: activeSession.id, at: NOW - 41 * MIN, type: 'session_start' },
  { id: 'a1', sessionId: activeSession.id, at: NOW - 41 * MIN + 20_000, type: 'switch', app: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92', category: 'focus', inIntent: true, ms: 16 * MIN },
  { id: 'a2', sessionId: activeSession.id, at: NOW - 25 * MIN, type: 'switch', app: '微信', bundleId: 'com.tencent.xinWeChat', category: 'comms', inIntent: false, ms: 2 * MIN },
  { id: 'a3', sessionId: activeSession.id, at: NOW - 23 * MIN, type: 'switch', app: 'Cursor', bundleId: 'com.todesktop.230313mzl4w4u92', category: 'focus', inIntent: true, ms: 9 * MIN },
  { id: 'a4', sessionId: activeSession.id, at: NOW - 14 * MIN, type: 'switch', app: 'Safari', bundleId: 'com.apple.Safari', category: 'reference', inIntent: true, ms: 5 * MIN },
  { id: 'a5', sessionId: activeSession.id, at: NOW - 9 * MIN, type: 'switch', app: '飞书', bundleId: 'com.bytedance.lark', category: 'comms', inIntent: false, ms: 1.5 * MIN },
  { id: 'a6', sessionId: activeSession.id, at: NOW - 7.5 * MIN, type: 'switch', app: '终端', bundleId: 'com.apple.Terminal', category: 'focus', inIntent: true, ms: 7.5 * MIN }
]

const settings: Settings = { ...DEFAULT_SETTINGS, globalAllowlist: ['com.apple.Terminal'] }

const todayStart = new Date(NOW)
todayStart.setHours(0, 0, 0, 0)
const todaySessions = allSessions.filter((s) => s.startedAt >= todayStart.getTime())
const todayReports = todaySessions.map((s) => buildReport(s, allEvents.filter((e) => e.sessionId === s.id)))
const todayIn = todayReports.reduce((sum, r) => sum + r.inIntentMs, 0)
const todayAll = todayReports.reduce((sum, r) => sum + r.inIntentMs + r.outIntentMs, 0)

function stateFor(view: string): AppState {
  const isActive = view === 'active' || view === 'paused' || view === 'meeting'
  const paused = view === 'paused'
  const session = isActive ? activeSession : null
  const events = isActive ? activeEvents : []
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
  const inIntentMs = events.reduce((sum, e) => (e.inIntent ? sum + (e.ms ?? 0) : sum), 0)
  const outIntentMs = events.reduce((sum, e) => (!e.inIntent ? sum + (e.ms ?? 0) : sum), 0)
  return {
    session,
    live: session
      ? {
          frontApp: {
            name: '终端',
            bundleId: 'com.apple.Terminal',
            category: 'focus',
            label: '工作台'
          },
          switches: events.filter((e) => e.type === 'switch').length,
          gateShown: session.gateShown,
          remainingMs: session.plannedMs - (NOW - session.startedAt),
          elapsedMs: NOW - session.startedAt,
          paused,
          pausedUntil: paused ? NOW + 8 * MIN : undefined,
          pausedMs: paused ? 12 * MIN : 0,
          quiet: view === 'meeting',
          inIntentMs,
          outIntentMs,
          recent
        }
      : null,
    settings,
    today: {
      sessions: todaySessions.length,
      inIntentMs: todayIn,
      consistency: todayAll > 0 ? todayIn / todayAll : 0
    },
    history: [...allSessions]
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 8)
      .map((s) => ({
        id: s.id,
        intent: s.intent,
        archetypeLabel: s.policy.archetypeLabel,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        plannedMs: s.plannedMs,
        consistency: buildReport(s, allEvents.filter((e) => e.sessionId === s.id)).consistency,
        gateShown: s.gateShown,
        active: false
      })),
    monitor: { active: true, frontApp: '终端', idle: false }
  }
}

export const gatePayload: GatePayload = {
  app: '微信',
  bundleId: 'com.tencent.xinWeChat',
  category: 'comms',
  intent: '接下来 90 分钟写完《意图守门员》的产品方案初稿',
  archetypeLabel: '深度输出',
  attempt: 3,
  prompt: '这是第 3 次了。你正在输出。这条消息值得打断一次连续写作吗？',
  severity: 'guard',
  autoDismissSec: 20,
  remainingMs: 41 * MIN
}

export function createMockApi(view = 'cockpit'): IkApi {
  let current = stateFor(view)
  return {
    getState: async () => current,
    previewPolicy: async (intent: string, minutes: number) => buildPolicy(intent, minutes),
    startSession: async (intent: string, minutes: number) => {
      current = stateFor('active')
      current.session = {
        ...activeSession,
        intent,
        plannedMs: minutes * MIN,
        startedAt: Date.now(),
        policy: buildPolicy(intent, minutes)
      }
      return current
    },
    endSession: async () => {
      const report = buildReport(hero.session, allEvents.filter((e) => e.sessionId === hero.session.id))
      current = stateFor('cockpit')
      return { report, state: current }
    },
    getReport: async (sessionId: string) => {
      const session = allSessions.find((s) => s.id === sessionId) ?? hero.session
      return buildReport(session, allEvents.filter((e) => e.sessionId === session.id))
    },
    getLedger: async (): Promise<Ledger> => buildLedger(allSessions, allEvents),
    updateSettings: async (patch: Partial<Settings>) => {
      Object.assign(settings, patch)
      return settings
    },
    respondGate: async () => undefined,
    openApp: async () => true,
    pauseSession: async () => current,
    resumeSession: async () => current,
    setVerdict: async (sessionId: string, bundleId: string, verdict: 'intent' | 'out') => {
      const session = allSessions.find((s) => s.id === sessionId) ?? hero.session
      session.overrides = { ...(session.overrides ?? {}), [bundleId]: verdict }
      return buildReport(session, allEvents.filter((e) => e.sessionId === session.id))
    },
    openMain: async () => undefined,
    quit: async () => undefined,
    onState: () => () => undefined,
    onGate: () => () => undefined,
    onGateClose: () => () => undefined,
    onRoute: () => () => undefined
  }
}

export const heroReport: Report = buildReport(hero.session, allEvents.filter((e) => e.sessionId === hero.session.id))
