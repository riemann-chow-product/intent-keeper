import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { AttentionEvent, Session } from '../shared/types'
import { buildPolicy } from '../electron/main/policy'
import { Store } from '../electron/main/store'

function dir(): string {
  return mkdtempSync(join(tmpdir(), 'ik-store-'))
}

// Inside the 60-day retention window, otherwise prune drops it on reload.
const startedAt = Date.now() - 60_000

function session(id: string): Session {
  return {
    id,
    intent: '写完方案',
    archetype: 'write',
    startedAt,
    plannedMs: 30 * 60_000,
    policy: buildPolicy('写完方案', 30),
    allowlist: [],
    gateShown: 0,
    delayed: 0,
    allowedOnce: 0,
    whitelisted: 0
  }
}

function event(id: string, sessionId: string, at: number): AttentionEvent {
  return {
    id,
    sessionId,
    at,
    type: 'switch',
    app: 'Cursor',
    bundleId: 'com.todesktop.cursor',
    category: 'focus',
    inIntent: true
  }
}

test('events append to NDJSON and survive a restart; sessions keep their JSON file', () => {
  const path = dir()
  const first = new Store(path)
  first.addSession(session('s1'))
  first.addEvent(event('e1', 's1', startedAt))
  first.addEvent(event('e2', 's1', startedAt + 1000))
  first.flush()

  const db = JSON.parse(readFileSync(join(path, 'intent-keeper.json'), 'utf8'))
  assert.equal(db.events, undefined, 'events are no longer inside the JSON blob')
  assert.equal(db.sessions.length, 1)
  const lines = readFileSync(join(path, 'events.ndjson'), 'utf8').trim().split('\n')
  assert.equal(lines.length, 2)

  const second = new Store(path)
  assert.equal(second.events.length, 2)
  assert.equal(second.events[1].id, 'e2')
  assert.equal(second.sessions.length, 1)
})

test('dwell time is recorded as a small patch and applied on reload', () => {
  const path = dir()
  const store = new Store(path)
  store.addSession(session('s1'))
  store.addEvent(event('e1', 's1', startedAt))
  store.closeLastSwitch('s1', startedAt + 42_000)
  store.flush()
  assert.equal(store.events[0].ms, 42_000)

  const patches = JSON.parse(readFileSync(join(path, 'event-patches.json'), 'utf8'))
  assert.deepEqual(patches, { e1: 42_000 })

  const reopened = new Store(path)
  assert.equal(reopened.events[0].ms, 42_000)
})

test('a legacy single-file database is migrated without losing events', () => {
  const path = dir()
  const legacy = {
    version: 1,
    sessions: [session('s1')],
    events: [event('e1', 's1', startedAt)],
    settings: { monitoring: false }
  }
  writeFileSync(join(path, 'intent-keeper.json'), JSON.stringify(legacy), 'utf8')

  const store = new Store(path)
  assert.equal(store.events.length, 1)
  assert.equal(store.settings.monitoring, false)
  const migrated = JSON.parse(readFileSync(join(path, 'intent-keeper.json'), 'utf8'))
  assert.equal(migrated.version, 2)
  assert.equal(migrated.events, undefined)
  assert.equal(readFileSync(join(path, 'events.ndjson'), 'utf8').trim().split('\n').length, 1)
})

test('a torn final line in the log is skipped rather than losing the whole log', () => {
  const path = dir()
  const store = new Store(path)
  store.addSession(session('s1'))
  store.addEvent(event('e1', 's1', startedAt))
  store.flush()
  const log = readFileSync(join(path, 'events.ndjson'), 'utf8')
  writeFileSync(join(path, 'events.ndjson'), `${log}{"id":"e2",`, 'utf8')

  const reopened = new Store(path)
  assert.equal(reopened.events.length, 1)
  assert.equal(reopened.events[0].id, 'e1')
})
