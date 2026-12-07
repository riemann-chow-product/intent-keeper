import assert from 'node:assert/strict'
import test from 'node:test'
import type { AttentionEvent, Category, Session } from '../shared/types'
import { buildPolicy } from '../electron/main/policy'
import { buildLedger, buildReport, verdictFor } from '../electron/main/report'

const START = 1_760_000_000_000

function session(patch: Partial<Session> = {}): Session {
  return {
    id: 's1',
    intent: '写完方案',
    archetype: 'write',
    startedAt: START,
    endedAt: START + 60 * 60_000,
    plannedMs: 60 * 60_000,
    policy: buildPolicy('写完方案', 60),
    allowlist: [],
    gateShown: 0,
    delayed: 0,
    allowedOnce: 0,
    whitelisted: 0,
    ...patch
  }
}

let seq = 0
function event(
  offsetMs: number,
  app: string,
  bundleId: string,
  category: Category,
  ms: number,
  inIntent: boolean,
  patch: Partial<AttentionEvent> = {}
): AttentionEvent {
  return {
    id: `e${++seq}`,
    sessionId: 's1',
    at: START + offsetMs,
    type: 'switch',
    app,
    bundleId,
    category,
    ms,
    inIntent,
    ...patch
  }
}

test('buildReport scores time by dwell and keeps consistency bounded', () => {
  const s = session()
  const events = [
    event(0, 'Cursor', 'com.todesktop.cursor', 'focus', 30 * 60_000, true),
    event(30 * 60_000, 'WeChat', 'com.tencent.xinWeChat', 'comms', 10 * 60_000, false),
    event(40 * 60_000, 'Cursor', 'com.todesktop.cursor', 'focus', 20 * 60_000, true)
  ]
  const report = buildReport(s, events, START + 60 * 60_000)
  assert.equal(report.inIntentMs, 50 * 60_000)
  assert.equal(report.outIntentMs, 10 * 60_000)
  assert.equal(report.consistency, 50 / 60)
  assert.equal(report.longestStreakMs, 30 * 60_000)
  assert.equal(report.switches, 3)
  assert.equal(report.topInterrupters[0].app, 'WeChat')
  assert.equal(report.score >= 0 && report.score <= 100, true)
})

test('browser time is flagged as unattributable without leaving the intent', () => {
  const report = buildReport(
    session(),
    [
      event(0, 'Safari', 'com.apple.Safari', 'reference', 20 * 60_000, true),
      event(20 * 60_000, 'Cursor', 'com.todesktop.cursor', 'focus', 10 * 60_000, true)
    ],
    START + 30 * 60_000
  )
  assert.equal(report.ambiguousMs, 20 * 60_000)
  assert.equal(report.inIntentMs, 30 * 60_000)
  assert.equal(report.apps.find((a) => a.bundleId === 'com.apple.Safari')?.ambiguous, true)
})

test('deferred entries collapse per app and are sorted by frequency', () => {
  const s = session({
    deferred: [
      { app: 'WeChat', bundleId: 'com.tencent.xinWeChat', category: 'comms', at: START + 1000, attempt: 1 },
      { app: 'WeChat', bundleId: 'com.tencent.xinWeChat', category: 'comms', at: START + 2000, attempt: 2 },
      { app: 'Bilibili', bundleId: 'tv.danmaku.bili', category: 'video', at: START + 3000, attempt: 1 }
    ]
  })
  const report = buildReport(s, [], START + 60 * 60_000)
  assert.equal(report.deferred.length, 2)
  assert.equal(report.deferred[0].app, 'WeChat')
  assert.equal(report.deferred[0].count, 2)
  assert.equal(report.deferred[0].lastAt, START + 2000)
})

test('a user verdict overrides the classifier everywhere', () => {
  const e = event(0, 'WeChat', 'com.tencent.xinWeChat', 'comms', 20 * 60_000, false)
  const s = session({ overrides: { 'com.tencent.xinWeChat': 'intent' } })
  assert.equal(verdictFor(s, e), true)
  const report = buildReport(s, [e], START + 20 * 60_000)
  assert.equal(report.consistency, 1)
  assert.equal(report.outIntentMs, 0)
  assert.equal(report.apps[0].corrected, true)
  assert.equal(report.apps[0].inIntent, true)
  assert.equal(report.topInterrupters.length, 0)
})

test('recovery follows the shape of the session, not the archetype template', () => {
  const fragmented = Array.from({ length: 6 }, (_, i) =>
    event(i * 3 * 60_000, 'WeChat', 'com.tencent.xinWeChat', 'comms', 90_000, false)
  )
  const report = buildReport(session(), fragmented, START + 30 * 60_000)
  assert.equal(report.recovery.title, '碎片切换后的低刺激复位')
  assert.match(report.recovery.reason ?? '', /6 次意图外切换/)

  const idle = buildReport(session(), [], START + 40 * 60_000)
  assert.equal(idle.recovery.title, '整段无切换后的收尾')

  const steady = buildReport(
    session(),
    [event(0, 'Cursor', 'com.todesktop.cursor', 'focus', 40 * 60_000, true)],
    START + 40 * 60_000
  )
  assert.equal(steady.recovery.title, '10 分钟低刺激恢复', 'one clean switch keeps the archetype template')
})

test('buildLedger spans seven days and honours overrides', () => {
  const s = session({
    startedAt: START - 2 * 86_400_000,
    endedAt: START - 2 * 86_400_000 + 30 * 60_000,
    overrides: { 'com.tencent.xinWeChat': 'intent' }
  })
  const e = {
    ...event(0, 'WeChat', 'com.tencent.xinWeChat', 'comms', 30 * 60_000, false),
    sessionId: s.id,
    at: s.startedAt
  }
  const ledger = buildLedger([s], [e], START)
  assert.equal(ledger.days.length, 7)
  assert.equal(ledger.sessions, 1)
  assert.equal(ledger.inIntentMs, 30 * 60_000)
  assert.equal(ledger.outIntentMs, 0)
  assert.equal(ledger.consistency, 1)
  assert.equal(ledger.hours.length, 24)
})
