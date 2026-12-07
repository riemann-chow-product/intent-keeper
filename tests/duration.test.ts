import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clampMinutes,
  DEFAULT_SESSION_MINUTES,
  durationLabel,
  MAX_SESSION_MINUTES,
  MIN_SESSION_MINUTES
} from '../shared/duration'

test('clampMinutes enforces the documented floor and ceiling', () => {
  assert.equal(clampMinutes(1), MIN_SESSION_MINUTES)
  assert.equal(clampMinutes(3), MIN_SESSION_MINUTES)
  assert.equal(clampMinutes(MIN_SESSION_MINUTES), MIN_SESSION_MINUTES)
  assert.equal(clampMinutes(90), 90)
  assert.equal(clampMinutes(900), MAX_SESSION_MINUTES)
})

test('clampMinutes rounds and rejects unusable input', () => {
  assert.equal(clampMinutes(25.4), 25)
  assert.equal(clampMinutes(25.6), 26)
  assert.equal(clampMinutes(0), DEFAULT_SESSION_MINUTES)
  assert.equal(clampMinutes(-10), DEFAULT_SESSION_MINUTES)
  assert.equal(clampMinutes(Number.NaN), DEFAULT_SESSION_MINUTES)
  assert.equal(clampMinutes(Number.POSITIVE_INFINITY), DEFAULT_SESSION_MINUTES)
  assert.equal(clampMinutes('' as unknown as number), DEFAULT_SESSION_MINUTES)
  assert.equal(clampMinutes(3, 30), MIN_SESSION_MINUTES, 'the floor wins over a caller fallback')
  assert.equal(clampMinutes(Number.NaN, 30), 30, 'a caller fallback only applies to unusable input')
})

test('durationLabel reads naturally for minutes and hours', () => {
  assert.equal(durationLabel(5), '5 分钟')
  assert.equal(durationLabel(90), '1 小时 30 分')
  assert.equal(durationLabel(120), '2 小时')
})
