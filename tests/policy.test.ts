import assert from 'node:assert/strict'
import test from 'node:test'
import type { LlmSettings, TaskArchetype } from '../shared/types'
import { buildPolicy, detectArchetype, parseDurationMinutes, refinePolicyWithLlm } from '../electron/main/policy'

const EXPECTED: Array<[string, TaskArchetype]> = [
  ['写完注意力守门员的方案初稿', 'write'],
  ['重构 thermostat 的调试逻辑', 'code'],
  ['复习论文，准备考试', 'study'],
  ['改一版 figma 界面原型', 'design'],
  ['下午开会评审需求', 'meet'],
  ['回复邮件并处理报销', 'admin'],
  ['午休散步放松一下', 'rest'],
  ['随便看看', 'generic']
]

test('detectArchetype maps every profile and falls back to generic', () => {
  for (const [intent, archetype] of EXPECTED) {
    assert.equal(detectArchetype(intent), archetype, intent)
  }
  assert.equal(detectArchetype('WRITE A DRAFT REPORT'), 'write', 'English keywords are case-insensitive')
})

test('parseDurationMinutes understands hours, minutes and English units', () => {
  assert.equal(parseDurationMinutes('接下来 90 分钟写完方案'), 90)
  assert.equal(parseDurationMinutes('专注 1.5 小时写代码'), 90)
  assert.equal(parseDurationMinutes('for 25 minutes'), 25)
  assert.equal(parseDurationMinutes('随便看看'), null)
})

test('buildPolicy keeps rules in allow -> guard -> block order with rationales', () => {
  const policy = buildPolicy('接下来 90 分钟写完方案初稿', 90)
  assert.equal(policy.archetype, 'write')
  assert.equal(policy.source, 'local')
  assert.equal(policy.rules.length > 0, true)
  const order = { allow: 0, guard: 1, block: 2 }
  for (let i = 1; i < policy.rules.length; i++) {
    assert.equal(order[policy.rules[i - 1].action] <= order[policy.rules[i].action], true)
  }
  assert.equal(policy.rationale.some((line) => line.includes('90 分钟')), true)
  assert.equal(policy.rationale.some((line) => line.includes('结束后一次性交还')), true)
  assert.equal(policy.recoveryPlan.length > 0, true)
  assert.equal(policy.rules.every((rule) => rule.reason.length > 0), true)
})

const OFF: LlmSettings = { enabled: false, baseUrl: '', apiKey: '', model: '' }
const ON: LlmSettings = { enabled: true, baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'test' }

function stubFetch(content: unknown): void {
  ;(globalThis as { fetch?: typeof fetch }).fetch = async () =>
    ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify(content) } }] })
    }) as Response
}

test('the LLM hook stays inert when disabled', async () => {
  const policy = buildPolicy('写完方案', 30)
  stubFetch({ block: ['focus'] })
  assert.deepEqual(await refinePolicyWithLlm(policy, '写完方案', OFF), policy)
})

test('the LLM hook can only tighten rules, never loosen them', async () => {
  const policy = buildPolicy('写完方案', 30)
  stubFetch({
    guard: ['focus', 'comms'],
    block: ['social', 'video'],
    rationale: ['a short extra reason']
  })
  const refined = await refinePolicyWithLlm(policy, '写完方案', ON)
  const actionOf = (category: string, source = refined) =>
    source.rules.find((rule) => rule.category === category)?.action
  const baseline = (category: string) => actionOf(category, policy)

  assert.equal(refined.source, 'llm')
  assert.equal(actionOf('focus'), 'guard', 'allow -> guard is accepted')
  assert.equal(actionOf('social'), 'block', 'an already blocked category stays blocked')
  assert.equal(actionOf('shopping'), baseline('shopping'), 'untouched categories are unchanged')
  assert.equal(refined.rationale.includes('a short extra reason'), true)
})

test('a malicious completion cannot unblock a category', async () => {
  const policy = buildPolicy('写完方案', 30)
  stubFetch({ allow: ['video', 'shopping'], block: ['focus'] })
  const refined = await refinePolicyWithLlm(policy, '写完方案', ON)
  assert.equal(refined.rules.find((rule) => rule.category === 'video')?.action, 'block')
  assert.equal(refined.rules.find((rule) => rule.category === 'shopping')?.action, 'block')
  assert.equal(refined.rules.find((rule) => rule.category === 'focus')?.action, 'block')
})
