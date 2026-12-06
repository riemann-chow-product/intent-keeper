import type {
  AttentionDebt,
  AppVerdict,
  AttentionEvent,
  Category,
  DeferredGroup,
  HourBucket,
  Insight,
  InterruptSource,
  Ledger,
  LedgerApp,
  LedgerDay,
  RecoveryPlan,
  Report,
  Session,
  TimelineSegment
} from '../../shared/types'
import { isBrowserApp } from './catalog'
import { recoveryFor } from './policy'

const INVEST: Category[] = ['focus', 'reference']
const HARVEST: Category[] = ['social', 'video', 'shopping', 'news']

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h} 小时 ${m} 分`
  if (m > 0) return `${m} 分 ${s} 秒`
  return `${s} 秒`
}

function shortDuration(ms: number): string {
  const minutes = ms / 60000
  if (minutes >= 60) return `${(minutes / 60).toFixed(1)} 小时`
  if (minutes >= 1) return `${Math.round(minutes)} 分钟`
  return `${Math.round(ms / 1000)} 秒`
}

function dayKey(ts: number): string {
  const d = new Date(ts)
  const m = `${d.getMonth() + 1}`.padStart(2, '0')
  const day = `${d.getDate()}`.padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function verdictFor(session: Session, event: AttentionEvent): boolean {
  const key = event.bundleId || event.app || ''
  const override = session.overrides?.[key]
  return override ? override === 'intent' : Boolean(event.inIntent)
}

function buildRecovery(
  session: Session,
  switches: AttentionEvent[],
  consistency: number,
  avgDwellMs: number,
  longestStreakMs: number
): RecoveryPlan {
  const base = recoveryFor(session.archetype)
  const minutes = consistency < 0.6 ? 15 : consistency < 0.8 ? 12 : 10
  const asPercent = (value: number) => `${Math.round(value * 100)}%`
  const out = switches.filter((e) => !verdictFor(session, e))
  const avgOutMs = out.length > 0 ? out.reduce((n, e) => n + (e.ms ?? 0), 0) / out.length : 0

  // Compare the two halves of the session: a collapse late in the block is a
  // different problem (and a different break) from steady fragmentation.
  if (switches.length >= 4) {
    const first = switches[0].at
    const last = switches[switches.length - 1].at
    const mid = (first + last) / 2
    const sumHalf = (from: number, to: number) => {
      const part = switches.filter((e) => e.at >= from && e.at <= to)
      const inside = part.filter((e) => verdictFor(session, e)).reduce((n, e) => n + (e.ms ?? 0), 0)
      const all = part.reduce((n, e) => n + (e.ms ?? 0), 0)
      return all > 0 ? inside / all : 0
    }
    const before = sumHalf(first, mid)
    const after = sumHalf(mid, last)
    const drop = before - after

    if (out.length >= 5 && avgOutMs < 180_000) {
      return {
        title: '碎片切换后的低刺激复位',
        minutes,
        reason: `这一段有 ${out.length} 次意图外切换，平均每次只停留 ${shortDuration(avgOutMs)}。频繁回头比一次长分心更贵。`,
        steps: [
          '离开屏幕 10 分钟：走路、倒水、看窗外，不碰手机。',
          '把刚才反复被打断的那件事写成一句可接手的话。',
          base.steps[2] ?? base.steps[0]
        ].slice(0, 3)
      }
    }

    if (drop >= 0.15) {
      return {
        title: '后半段塌陷后的短恢复',
        minutes,
        reason: `前半段 ${asPercent(before)} → 后半段 ${asPercent(after)}，最长连续 ${shortDuration(longestStreakMs)}。`,
        steps: [
          '先站起来做 3 分钟呼吸，不要立刻打开信息流。',
          '下一段把最难的部分放在最前面，写一句话作为起点。',
          base.steps[0]
        ].slice(0, 3)
      }
    }
  }

  if (switches.length === 0) {
    return {
      title: '整段无切换后的收尾',
      minutes,
      reason: '整段没有意图外切换，上下文是完整的。',
      steps: [
        '站起来活动 5 分钟，别马上开信息流。',
        '把刚才停在哪一句话写下来，下次接手不用重建上下文。',
        base.steps[0]
      ].slice(0, 3)
    }
  }

  return { title: base.title, minutes, steps: base.steps }
}

export function buildReport(session: Session, events: AttentionEvent[], now = Date.now()): Report {
  const endedAt = session.endedAt ?? now
  const switches = events.filter((e) => e.type === 'switch' && e.ms != null)
  const totalMs = Math.max(0, endedAt - session.startedAt)
  const verdict = (event: AttentionEvent) => verdictFor(session, event)

  let inIntentMs = 0
  let outIntentMs = 0
  let ambiguousMs = 0
  let longestStreakMs = 0
  let streak = 0
  const interruptMap = new Map<string, InterruptSource>()

  for (const event of switches) {
    const ms = event.ms ?? 0
    const inIntent = verdict(event)
    const key = event.bundleId || event.app || 'unknown'
    if (inIntent && isBrowserApp(event.bundleId ?? '')) ambiguousMs += ms
    if (inIntent) {
      inIntentMs += ms
      streak += ms
      longestStreakMs = Math.max(longestStreakMs, streak)
    } else {
      outIntentMs += ms
      streak = 0
      const existing = interruptMap.get(key)
      if (existing) {
        existing.count += 1
        existing.ms += ms
      } else {
        interruptMap.set(key, {
          app: event.app ?? '未知应用',
          bundleId: event.bundleId ?? '',
          category: event.category ?? 'unknown',
          count: 1,
          ms
        })
      }
    }
  }

  const accounted = inIntentMs + outIntentMs
  const consistency = accounted > 0 ? inIntentMs / accounted : 0
  const switchesCount = switches.length
  const avgDwellMs = switchesCount > 0 ? accounted / switchesCount : totalMs
  const topInterrupters = [...interruptMap.values()].sort((a, b) => b.count - a.count || b.ms - a.ms).slice(0, 4)

  const timeline: TimelineSegment[] = []
  for (const event of switches) {
    const ms = event.ms ?? 0
    if (ms < 1500) continue
    const segment: TimelineSegment = {
      start: event.at,
      end: event.at + ms,
      app: event.app ?? '未知',
      category: event.category ?? 'unknown',
      inIntent: verdict(event)
    }
    const last = timeline[timeline.length - 1]
    if (last && last.app === segment.app && last.inIntent === segment.inIntent && segment.start - last.end < 2000) {
      last.end = segment.end
    } else {
      timeline.push(segment)
    }
  }

  const deferred: DeferredGroup[] = []
  const deferredMap = new Map<string, DeferredGroup>()
  for (const entry of session.deferred ?? []) {
    const key = entry.bundleId || entry.app
    const existing = deferredMap.get(key)
    if (existing) {
      existing.count += 1
      existing.lastAt = Math.max(existing.lastAt, entry.at)
    } else {
      const group: DeferredGroup = {
        app: entry.app,
        bundleId: entry.bundleId,
        category: entry.category,
        count: 1,
        lastAt: entry.at
      }
      deferredMap.set(key, group)
      deferred.push(group)
    }
  }
  deferred.sort((a, b) => b.count - a.count || b.lastAt - a.lastAt)

  const verdictMap = new Map<string, AppVerdict>()
  for (const event of switches) {
    const key = event.bundleId || event.app || 'unknown'
    const existing = verdictMap.get(key)
    const inIntent = verdict(event)
    if (existing) {
      existing.ms += event.ms ?? 0
      existing.visits += 1
      existing.inIntent = inIntent
    } else {
      verdictMap.set(key, {
        app: event.app ?? '未知应用',
        bundleId: event.bundleId ?? '',
        category: event.category ?? 'unknown',
        ms: event.ms ?? 0,
        visits: 1,
        inIntent,
        ambiguous: isBrowserApp(event.bundleId ?? ''),
        corrected: Boolean(session.overrides?.[key])
      })
    }
  }
  const apps = [...verdictMap.values()].sort((a, b) => b.ms - a.ms)

  const outVisits = switches.filter((e) => !verdict(e)).length
  const dwellScore = Math.min(1, avgDwellMs / 240_000) * 18
  const controlScore = Math.max(0, 20 - outVisits * 2.5)
  const score = Math.round(Math.min(100, consistency * 62 + dwellScore + controlScore))

  const insights: Insight[] = []
  const top = topInterrupters[0]
  const topApp = top?.app ?? ''

  if (consistency >= 0.85) {
    insights.push({
      title: '上下文保护住了',
      body: `${Math.round(consistency * 100)}% 的时间留在了声明的意图里，最长一次连续 ${shortDuration(longestStreakMs)} 没有切走。`,
      tone: 'good'
    })
  } else if (consistency >= 0.6) {
    insights.push({
      title: '意图一致性偏低',
      body: `只有 ${Math.round(consistency * 100)}% 的时间在意图内，${topApp ? `${topApp} 是最大的漏点` : '切换比较零散'}。`,
      tone: 'warn'
    })
  } else {
    insights.push({
      title: '这段守门基本没守住',
      body: `${Math.round(consistency * 100)}% 的时间在意图外。要么意图定得太窄，要么这段本来就不该开始——下次把意图写成一件 30 分钟内能完成的事。`,
      tone: 'warn'
    })
  }

  if (top) {
    insights.push({
      title: `${top.app} 打断了 ${top.count} 次`,
      body: `累计 ${shortDuration(top.ms)}，平均每次 ${shortDuration(top.ms / top.count)}。这类入口建议整段延迟，而不是每次单独判断。`,
      tone: 'warn'
    })
  }

  if (switchesCount > 0 && avgDwellMs < 90_000) {
    insights.push({
      title: '切换过碎',
      body: `平均每次只停留 ${shortDuration(avgDwellMs)}。频繁切换比长时间分心更贵：每次都要重新加载上下文，且容易漏掉细节。`,
      tone: 'warn'
    })
  }

  if (session.gateShown > 0) {
    insights.push({
      title: `守门触发 ${session.gateShown} 次，你延迟了 ${session.delayed} 次`,
      body:
        session.allowedOnce > session.delayed
          ? '你更多选择「只放 5 分钟」——短时放行容易变成多次回头，下次可以试试整段延迟。'
          : '延迟生效得不错：把打断攒到结束后统一处理，比每次中断再恢复便宜得多。',
      tone: session.allowedOnce > session.delayed ? 'info' : 'good'
    })
  } else if (totalMs > 15 * 60_000) {
    insights.push({
      title: '整段没有触发守门',
      body: '说明你在意图内工作，或者守门范围偏松。想更严格的话，把通讯类也改成「先问再放」。',
      tone: 'info'
    })
  }

  if (session.whitelisted > 0) {
    insights.push({
      title: `本次会话有 ${session.whitelisted} 个应用被加入白名单`,
      body: '白名单会随会话结束失效。如果同一个应用每次都被放行，说明它其实是工作流的一部分，可以在设置里设成常驻放行。',
      tone: 'info'
    })
  }

  if (ambiguousMs > 0 && accounted > 0 && ambiguousMs / accounted >= 0.2) {
    insights.push({
      title: '浏览器时间无法判定站点',
      body: `${shortDuration(ambiguousMs)} 被记为「资料查阅」并计入意图内，但守门只能看到应用、看不到标签页。这约 ${Math.round((ambiguousMs / accounted) * 100)}% 的时间其实没有依据——把查资料和娱乐放进不同浏览器或窗口，下次才判得准。`,
      tone: 'info'
    })
  }

  const recovery = buildRecovery(session, switches, consistency, avgDwellMs, longestStreakMs)

  return {
    sessionId: session.id,
    intent: session.intent,
    archetype: session.archetype,
    archetypeLabel: session.policy.archetypeLabel,
    startedAt: session.startedAt,
    endedAt,
    plannedMs: session.plannedMs,
    totalMs,
    ambiguousMs,
    pausedMs: session.pausedMs ?? 0,
    inIntentMs,
    outIntentMs,
    consistency,
    switches: switchesCount,
    avgDwellMs,
    longestStreakMs,
    gateShown: session.gateShown,
    delayed: session.delayed,
    allowedOnce: session.allowedOnce,
    whitelisted: session.whitelisted,
    score,
    topInterrupters,
    apps,
    deferred,
    timeline,
    insights,
    recovery
  }
}

const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function buildLedger(sessions: Session[], events: AttentionEvent[], now = Date.now()): Ledger {
  const days: LedgerDay[] = []
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const windowStart = startOfToday.getTime() - 6 * 86400_000

  for (let i = 0; i < 7; i++) {
    const dayStart = windowStart + i * 86400_000
    const dayEnd = dayStart + 86400_000
    const daySessions = sessions.filter((s) => {
      const ts = s.endedAt ?? s.startedAt
      return ts >= dayStart && ts < dayEnd
    })
    let inMs = 0
    let outMs = 0
    for (const session of daySessions) {
      const report = buildReport(session, events.filter((e) => e.sessionId === session.id))
      inMs += report.inIntentMs
      outMs += report.outIntentMs
    }
    const accounted = inMs + outMs
    const d = new Date(dayStart)
    days.push({
      date: dayKey(dayStart),
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      inIntentMs: inMs,
      outIntentMs: outMs,
      sessions: daySessions.length,
      consistency: accounted > 0 ? inMs / accounted : 0
    })
  }

  const recent = sessions.filter((s) => (s.endedAt ?? s.startedAt) >= windowStart)
  const recentIds = new Set(recent.map((s) => s.id))
  const windowEvents = events.filter((e) => recentIds.has(e.sessionId) && e.type === 'switch' && e.ms != null)
  const sessionOverrides = new Map(recent.map((s) => [s.id, s.overrides ?? {}] as const))
  const inIntentOf = (e: AttentionEvent): boolean => {
    const override = sessionOverrides.get(e.sessionId)?.[e.bundleId || e.app || '']
    return override ? override === 'intent' : Boolean(e.inIntent)
  }

  const appMap = new Map<string, LedgerApp>()
  const hours: HourBucket[] = Array.from({ length: 24 }, (_, hour) => ({ hour, inMs: 0, outMs: 0 }))
  let totalIn = 0
  let totalOut = 0

  for (const event of windowEvents) {
    const ms = event.ms ?? 0
    const key = event.bundleId || event.app || 'unknown'
    const category = event.category ?? 'unknown'
    const hour = new Date(event.at).getHours()
    const inIntent = inIntentOf(event)
    if (inIntent) {
      hours[hour].inMs += ms
      totalIn += ms
    } else {
      hours[hour].outMs += ms
      totalOut += ms
    }
    if (category === 'system') continue
    const existing = appMap.get(key)
    if (existing) {
      existing.ms += ms
      if (!inIntent) existing.outMs += ms
      existing.visits += 1
    } else {
      appMap.set(key, {
        app: event.app ?? '未知应用',
        bundleId: event.bundleId ?? '',
        category,
        ms,
        outMs: inIntent ? 0 : ms,
        visits: 1,
        kind: INVEST.includes(category) ? 'invest' : HARVEST.includes(category) ? 'harvest' : 'recover',
        ambiguous: isBrowserApp(event.bundleId ?? '')
      })
    }
  }

  const apps = [...appMap.values()].sort((a, b) => b.ms - a.ms).slice(0, 9)
  const accounted = totalIn + totalOut

  const debt: AttentionDebt[] = hours
    .map((bucket) => {
      const hourEvents = windowEvents.filter(
        (e) => new Date(e.at).getHours() === bucket.hour && !inIntentOf(e)
      )
      const byApp = new Map<string, number>()
      for (const event of hourEvents) {
        byApp.set(event.app ?? '未知', (byApp.get(event.app ?? '未知') ?? 0) + (event.ms ?? 0))
      }
      const topApp = [...byApp.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
      return { hour: bucket.hour, outMs: bucket.outMs, topApp }
    })
    .filter((item) => item.outMs > 60_000)
    .sort((a, b) => b.outMs - a.outMs)
    .slice(0, 3)

  const first = new Date(windowStart)
  const last = new Date(windowStart + 6 * 86400_000)
  const weekLabel = `${first.getMonth() + 1}/${first.getDate()} – ${last.getMonth() + 1}/${last.getDate()}`

  return {
    days,
    apps,
    hours,
    totalMs: accounted,
    inIntentMs: totalIn,
    outIntentMs: totalOut,
    consistency: accounted > 0 ? totalIn / accounted : 0,
    sessions: recent.length,
    debt,
    weekLabel
  }
}

export function weekdayLabel(date: string): string {
  const d = new Date(`${date}T00:00:00`)
  return WEEKDAY[d.getDay()]
}

export { shortDuration, dayKey }
