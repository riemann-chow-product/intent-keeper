import assert from 'node:assert/strict'
import test from 'node:test'
import { allowlistMatches, describeApp, isAllowlisted } from '../electron/main/catalog'
import { buildPolicy } from '../electron/main/policy'

// Bundle ids as they really ship on macOS: WPS registers `com.kingsoft.wpsoffice.mac`,
// not the `com.kingsoft.wpsoffice` an exact-match table would expect.
const WPS = { bundleId: 'com.kingsoft.wpsoffice.mac', name: 'WPS Office' }
const WORKBUDDY = { bundleId: 'com.workbuddy.workbuddy-ai', name: 'WorkBuddy AI' }

test('office documents and AI assistants are work surfaces, not unknown', () => {
  const wps = describeApp(WPS.bundleId, WPS.name)
  assert.equal(wps.category, 'focus')
  assert.equal(wps.label, '工作台')

  const buddy = describeApp(WORKBUDDY.bundleId, WORKBUDDY.name)
  assert.equal(buddy.category, 'focus')

  // The older WPS bundle id keeps working, so the fix is not a regression.
  assert.equal(describeApp('com.kingsoft.wpsoffice', 'WPS Office').category, 'focus')
  assert.equal(describeApp('com.openai.chat', 'ChatGPT').category, 'focus')
})

test('an app nobody knows about still lands in the ask-first bucket', () => {
  const other = describeApp('com.example.mystery', 'Mystery')
  assert.equal(other.category, 'unknown')
  assert.equal(other.label, '未分类')
})

test('polishing a deck lets WPS and the assistant through untouched', () => {
  const policy = buildPolicy('打磨PPT', 45)
  assert.equal(policy.archetype, 'write')
  assert.equal(policy.rules.find((rule) => rule.category === 'focus')?.action, 'allow')
  // The safety net stays: an unknown app is still asked about, not waved through.
  assert.equal(policy.rules.find((rule) => rule.category === 'unknown')?.action, 'guard')
})

test('allowlist entries match a name, an exact bundle id and a bundle family', () => {
  assert.equal(allowlistMatches('WPS Office', WPS), true)
  assert.equal(allowlistMatches('com.kingsoft.wpsoffice.mac', WPS), true)
  assert.equal(allowlistMatches('com.kingsoft.wpsoffice', WPS), true, 'a family prefix covers its variants')
  assert.equal(allowlistMatches('com.kingsoft.', WPS), true, 'a trailing dot is tolerated')
  assert.equal(allowlistMatches('  COM.KINGSOFT.WPSOFFICE.MAC  ', WPS), true)
  assert.equal(allowlistMatches('com.kingsoftx', WPS), false, 'prefixes must break on a dot')
  assert.equal(allowlistMatches('Pages', WPS), false)
  assert.equal(allowlistMatches('   ', WPS), false)
})

test('isAllowlisted is true when any entry matches', () => {
  assert.equal(isAllowlisted([], WORKBUDDY), false)
  assert.equal(isAllowlisted(['', 'Slack'], WORKBUDDY), false)
  assert.equal(isAllowlisted(['Slack', 'WorkBuddy AI'], WORKBUDDY), true)
})
