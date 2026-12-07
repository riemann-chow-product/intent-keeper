import assert from 'node:assert/strict'
import test from 'node:test'
import { rollLog } from '../electron/main/diagnostics'

test('the diagnostic log keeps its tail once it exceeds its budget', () => {
  const short = 'a'.repeat(100)
  assert.equal(rollLog(short), short)

  const long = 'x'.repeat(256 * 1024 + 500)
  const rolled = rollLog(long)
  assert.equal(rolled.length, 256 * 1024)
  assert.equal(rolled, long.slice(-256 * 1024))
})
