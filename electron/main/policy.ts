import type {
  Category,
  GatePolicy,
  LlmSettings,
  PolicyRule,
  TaskArchetype
} from '../../shared/types'
import { CATEGORY_LABELS, SAMPLE_APPS } from './catalog'

/**
 * The local intent engine.
 *
 * It is deliberately deterministic: a gatekeeper that changes its mind because
 * of a sampling temperature is worse than no gatekeeper. The LLM hook at the
 * bottom is optional and only ever *narrows* what the local engine decided.
 */

interface Profile {
  label: string
  summary: string
  allow: Category[]
  guard: Category[]
  block: Category[]
  guardPrompt: string
  rationale: string[]
  recovery: string[]
  recoveryTitle: string
}

const PROFILES: Record<TaskArchetype, Profile> = {
  write: {
    label: '深度输出',
    summary: '写东西最贵的是上下文重建。通讯类改成批处理，信息流类直接延迟。',
    allow: ['focus', 'reference', 'system'],
    guard: ['comms', 'unknown'],
    block: ['social', 'video', 'shopping', 'news'],
    guardPrompt: '你正在输出。这条消息值得打断一次连续写作吗？',
    rationale: [
      '意图里出现「写 / 方案 / 文档」，判定为深度输出型任务',
      '输出型任务的成本不在打字，而在上下文重建：一次打断平均要 8–20 分钟才能回到原来的句子',
      '文档（WPS / Office）、AI 助手与终端同属工作台：在它们之间来回切换就是任务本身，不设守门',
      '微信、飞书是高频低价值打断源，改为结束后统一处理，比「只看一眼」便宜得多',
      '浏览器保持放行：查资料是任务的一部分，不是分心'
    ],
    recoveryTitle: '10 分钟低刺激恢复',
    recovery: [
      '站起来，看 6 米外的固定物体 20 秒，让睫状肌复位',
      '喝一杯水，顺手把刚才停在哪一句话写下来，下次接手不用重建上下文',
      '不要打开任何信息流：写作后的第一波多巴胺最容易换成 40 分钟滑动'
    ]
  },
  code: {
    label: '构建调试',
    summary: '终端和编辑器是主战场。通讯可延迟，娱乐类直接拦截。',
    allow: ['focus', 'reference', 'system'],
    guard: ['comms', 'unknown'],
    block: ['social', 'video', 'shopping', 'news'],
    guardPrompt: '你正在构建。切走一次，思维栈就得重来一遍。要延迟吗？',
    rationale: [
      '意图指向编码 / 调试，判定为构建型任务，需要长驻的思维栈',
      '编译、调试、推演的成本远高于一条消息延迟 40 分钟的成本',
      'AI 助手与终端、编辑器同属工作台，来回切换是编码流程的一部分，不计为分心',
      '浏览器保留放行：查文档、搜报错本来就是工作流的一环',
      '通讯设成延迟而不是封死：真正的线上事故通常走电话，不走聊天框'
    ],
    recoveryTitle: '8 分钟离屏恢复',
    recovery: [
      '离开椅子，走 200 步，让注意力从「局部变量」退到「整体结构」',
      '闭眼 60 秒做 4-7-8 呼吸，把编译期的紧绷降下来',
      '回来先看一遍 diff 再动手，避免恢复期的低质量改动'
    ]
  },
  study: {
    label: '输入学习',
    summary: '输入型任务怕碎片。保留阅读入口，拦掉所有「顺手看一眼」。',
    allow: ['focus', 'reference', 'system'],
    guard: ['comms', 'unknown'],
    block: ['social', 'video', 'shopping', 'news'],
    guardPrompt: '你正在读东西。现在切走，刚才那一段就白读了。',
    rationale: [
      '意图指向学习 / 阅读 / 研究，判定为输入型任务',
      '输入型任务对碎片最敏感：一次切换会让刚建立的语义网络断掉',
      '资讯类一并拦截：它看起来像学习，实际是低成本多巴胺',
      '保留浏览器与笔记应用，它们是输入流程的载体'
    ],
    recoveryTitle: '12 分钟记忆巩固',
    recovery: [
      '合上材料，用 3 句话复述刚学到的核心结论（主动回忆比再读一遍有效）',
      '起身走动 3 分钟，让大脑做一次离线整理',
      '再回来时先看自己写的 3 句话，不要立刻翻原文'
    ]
  },
  design: {
    label: '视觉创作',
    summary: '设计靠的是连续的比较与微调，切换一次就得重新建立审美基准。',
    allow: ['focus', 'reference', 'system'],
    guard: ['comms', 'unknown'],
    block: ['social', 'video', 'shopping', 'news'],
    guardPrompt: '你正在调视觉。现在切走，审美基准要重新建立。',
    rationale: [
      '意图指向设计 / 原型 / 视觉，判定为创作型任务',
      '设计依赖连续比较：切换会打断「刚才那版为什么不对」的判断链',
      '参考图库放行，信息流拦截：前者是素材，后者是消耗',
      '通讯延迟处理，避免「顺便看一眼群」变成改稿中断'
    ],
    recoveryTitle: '6 分钟视觉复位',
    recovery: [
      '看 20 米外的远景 30 秒，缓解长时间近距离用眼',
      '把这一版截图存下来，写一句「下一版要改什么」',
      '不要立刻刷设计社区：比较心态会在恢复期放大焦虑'
    ]
  },
  meet: {
    label: '同步沟通',
    summary: '会议期间通讯必须放行，真正要拦的是会中滑向信息流。',
    allow: ['comms', 'focus', 'reference', 'system'],
    guard: ['social', 'news', 'unknown'],
    block: ['video', 'shopping'],
    guardPrompt: '会还在开。现在切到信息流，刚才那一段你就漏了。',
    rationale: [
      '意图指向会议 / 沟通 / 对齐，通讯类必须放行，否则守门变成添乱',
      '会议的真实风险不是消息，而是「会中顺手滑一下」导致漏掉关键结论',
      '视频与购物在会议场景没有正当理由，直接拦截',
      '资讯改成先问一句：行业新闻有时是会议素材，交给用户判断'
    ],
    recoveryTitle: '5 分钟会后落地',
    recovery: [
      '趁记忆还热，写下 3 条结论 + 1 个待办，别等会后回忆',
      '站起来活动肩颈 60 秒，会议久坐比会议内容更耗人',
      '把待办直接放进今天的清单，不要留在聊天记录里'
    ]
  },
  admin: {
    label: '事务处理',
    summary: '事务型任务切换成本低，只拦真正的黑洞：短视频、购物、社交。',
    allow: ['focus', 'comms', 'reference', 'system', 'news'],
    guard: ['social', 'video', 'unknown'],
    block: ['shopping'],
    guardPrompt: '这件事可以等 30 分钟。要延迟到事务处理结束吗？',
    rationale: [
      '意图指向邮件 / 报销 / 整理，判定为事务型任务',
      '事务型任务本身就在切换，过度守门只会增加摩擦，所以放行通讯与资讯',
      '短视频是事务处理中最典型的黑洞：它以「休息一下」开始，以 40 分钟结束',
      '购物只在明确要买的时候才合理，默认拦截'
    ],
    recoveryTitle: '5 分钟切换呼吸',
    recovery: [
      '把刚处理完的事在清单上划掉，给大脑一个明确的结束信号',
      '远眺 20 秒，再做 5 次深呼吸',
      '下一段任务开始前，先写一句意图，别直接点开下一个窗口'
    ]
  },
  rest: {
    label: '主动恢复',
    summary: '休息时该拦的不是娱乐，而是「假恢复」和工作入口。',
    allow: ['system', 'reference'],
    guard: ['comms', 'video', 'focus', 'unknown'],
    block: ['social', 'news', 'shopping'],
    guardPrompt: '你在休息。这个入口会把你带回工作状态，确定要打开吗？',
    rationale: [
      '意图指向休息 / 恢复，守门方向反过来：保护恢复，不被工作切走',
      '短视频属于「假恢复」：刺激更强，15 分钟后疲劳感反而上升',
      '通讯改成先问一句，避免一条工作消息把整段恢复吃掉',
      '信息流与购物直接拦截，它们对恢复没有任何贡献'
    ],
    recoveryTitle: '真正的 15 分钟恢复',
    recovery: [
      '闭眼或远眺 3 分钟，什么都不输入',
      '走动或拉伸 5 分钟，让身体先于大脑放松',
      '如果一定要看屏幕，选长内容而不是信息流：节奏由你控制'
    ]
  },
  generic: {
    label: '通用守门',
    summary: '意图不够具体，按「保护上下文」的默认策略守门。',
    allow: ['focus', 'reference', 'system'],
    guard: ['comms', 'social', 'news', 'unknown'],
    block: ['video', 'shopping'],
    guardPrompt: '这符合你刚才声明的意图吗？',
    rationale: [
      '意图里没有明确的动作类型，采用默认策略：保住上下文，拦掉黑洞',
      '通讯和资讯改成先问一句，把判断权交回给你',
      '视频与购物默认拦截：它们几乎不会是一次专注任务的一部分',
      '下次可以把意图写得更具体（写什么、写多久），守门会更准'
    ],
    recoveryTitle: '10 分钟恢复',
    recovery: [
      '离开屏幕，走动 3 分钟',
      '喝水，不要顺手打开信息流',
      '回到任务前，用一句话复述你正在做的事'
    ]
  }
}

const KEYWORDS: Array<[TaskArchetype, string[]]> = [
  ['write', ['写', '方案', '文档', '稿', '报告', '提案', '文案', 'ppt', '幻灯', '周报', '论文', '总结', 'write', 'draft', 'doc', 'essay', 'report', 'proposal', 'blog', 'slide']],
  ['code', ['代码', '编程', '开发', '重构', '调试', '联调', '接口', '部署', '算法', '修bug', '改bug', 'code', 'coding', 'refactor', 'debug', 'implement', 'deploy', 'pr']],
  ['study', ['学习', '复习', '阅读', '看书', '读论文', '研究', '课程', '备考', '背单词', 'study', 'read', 'research', 'learn', 'paper', 'course']],
  ['design', ['设计', '原型', '视觉', '界面', '改版', 'figma', 'design', 'mock', 'ui', 'ux']],
  ['meet', ['会议', '开会', '面试', '沟通', '对齐', '评审', '讨论', 'meeting', 'call', 'interview', 'sync', 'review']],
  ['admin', ['邮件', '回复', '报销', '整理', '排期', '表格', '审批', '清单', 'email', 'inbox', 'expense', 'admin', 'cleanup']],
  ['rest', ['休息', '放松', '冥想', '散步', '睡觉', '恢复', '午休', '发呆', 'rest', 'break', 'relax', 'walk', 'nap', 'meditate']]
]

export function detectArchetype(intent: string): TaskArchetype {
  const text = intent.toLowerCase()
  let best: TaskArchetype = 'generic'
  let bestScore = 0
  for (const [archetype, words] of KEYWORDS) {
    let score = 0
    for (const word of words) {
      if (text.includes(word)) score += word.length >= 3 ? 2 : 1
    }
    if (score > bestScore) {
      bestScore = score
      best = archetype
    }
  }
  return best
}

export function parseDurationMinutes(intent: string): number | null {
  // A word boundary would fail right after a Chinese unit ("90 分钟写完"), so
  // guard against a following digit instead. This keeps "25 minutes" working
  // while making the Chinese phrasing actually parse.
  const hourMatch = intent.match(/(\d+(?:\.\d+)?)\s*(?:个)?\s*(?:小时|钟头|hours?|hrs?|h)(?!\d)/i)
  if (hourMatch) return Math.round(parseFloat(hourMatch[1]) * 60)
  const minMatch = intent.match(/(\d+)\s*(?:分钟|分|minutes?|mins?|m)(?!\d)/i)
  if (minMatch) return Math.round(parseFloat(minMatch[1]))
  return null
}

function ruleFor(category: Category, action: PolicyRule['action'], reason: string): PolicyRule {
  return {
    category,
    action,
    reason,
    apps: SAMPLE_APPS[category] ?? []
  }
}

const ACTION_REASON: Record<PolicyRule['action'], string> = {
  allow: '任务本身需要，直接放行',
  guard: '可能合理也可能分心，先问一句再放',
  block: '几乎不会是这件事的一部分，延迟到结束后'
}

export function buildPolicy(intent: string, minutes: number): GatePolicy {
  const archetype = detectArchetype(intent)
  const profile = PROFILES[archetype]
  const rules: PolicyRule[] = []

  for (const category of profile.allow) {
    rules.push(ruleFor(category, 'allow', ACTION_REASON.allow))
  }
  for (const category of profile.guard) {
    rules.push(ruleFor(category, 'guard', ACTION_REASON.guard))
  }
  for (const category of profile.block) {
    rules.push(ruleFor(category, 'block', ACTION_REASON.block))
  }

  // Keep the card readable: 放行 → 先问 → 拦截
  const order: Record<PolicyRule['action'], number> = { allow: 0, guard: 1, block: 2 }
  rules.sort((a, b) => order[a.action] - order[b.action])

  const blockedLabels = profile.block.map((c) => CATEGORY_LABELS[c]).join('、')
  const rationale = [...profile.rationale]
  if (blockedLabels) {
    rationale.push(`本次会话拦截范围：${blockedLabels}；延迟的内容会在结束后一次性交还给你`)
  }
  rationale.push(`守门时长 ${minutes} 分钟，结束后自动生成注意力切换报告`)

  return {
    archetype,
    archetypeLabel: profile.label,
    summary: profile.summary,
    rules,
    allowApps: [],
    guardPrompt: profile.guardPrompt,
    rationale,
    recoveryPlan: profile.recovery,
    source: 'local'
  }
}

export function recoveryFor(archetype: TaskArchetype): { title: string; steps: string[] } {
  const profile = PROFILES[archetype]
  return { title: profile.recoveryTitle, steps: profile.recovery }
}

/**
 * Optional LLM pass. It may only *narrow* the gate (turn allow into guard, or
 * guard into block); anything else is rejected so a bad completion can never
 * silently unblock WeChat.
 */
export async function refinePolicyWithLlm(
  policy: GatePolicy,
  intent: string,
  settings: LlmSettings
): Promise<GatePolicy> {
  if (!settings.enabled || !settings.apiKey || !settings.baseUrl) return policy
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 7000)
  try {
    const res = await fetch(`${settings.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${settings.apiKey}`
      },
      body: JSON.stringify({
        model: settings.model || 'gpt-4o-mini',
        temperature: 0,
        messages: [
          {
            role: 'system',
            content:
              'You tune an attention gatekeeper. Given a user intent and a baseline policy, reply with JSON only: {"guard":["category"],"block":["category"],"rationale":["one sentence"]}. Categories: focus, comms, social, video, shopping, news, reference, system, unknown. You may only make the gate stricter.'
          },
          {
            role: 'user',
            content: JSON.stringify({
              intent,
              baseline: policy.rules.map((r) => ({ category: r.category, action: r.action }))
            })
          }
        ]
      })
    })
    if (!res.ok) return policy
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
    const raw = data.choices?.[0]?.message?.content?.replace(/```json|```/g, '').trim()
    if (!raw) return policy
    const parsed = JSON.parse(raw) as { guard?: string[]; block?: string[]; rationale?: string[] }
    const strictness: Record<PolicyRule['action'], number> = { allow: 0, guard: 1, block: 2 }
    const valid = new Set(Object.keys(CATEGORY_LABELS))
    const next = policy.rules.map((rule) => {
      let action = rule.action
      if (parsed.block?.includes(rule.category) && strictness[action] < 2) action = 'block'
      if (parsed.guard?.includes(rule.category) && strictness[action] < 1) action = 'guard'
      return { ...rule, action }
    })
    const rationale = [...policy.rationale]
    for (const line of parsed.rationale ?? []) {
      if (typeof line === 'string' && line.length < 160) rationale.push(line)
    }
    return {
      ...policy,
      rules: next.sort((a, b) => strictness[a.action] - strictness[b.action]),
      rationale,
      source: 'llm'
    }
  } catch {
    return policy
  } finally {
    clearTimeout(timer)
  }
}

export function isKnownCategory(value: string): value is Category {
  return value in CATEGORY_LABELS
}
