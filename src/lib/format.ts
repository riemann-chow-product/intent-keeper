import type { Category } from '@shared/types'
import { CATEGORY_LABELS } from '../../electron/main/catalog'

export const categoryLabel = (category: Category): string => CATEGORY_LABELS[category] ?? '未分类'

export const CATEGORY_COLOR: Record<Category, string> = {
  focus: '#6ee7b7',
  reference: '#7cc7f5',
  comms: '#f0b36a',
  social: '#f07178',
  video: '#b9a6f5',
  shopping: '#f5a3c7',
  news: '#9fb2c4',
  system: '#4e5763',
  unknown: '#5b6674'
}

export function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = `${m}`.padStart(2, '0')
  const ss = `${s}`.padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function human(ms: number): string {
  const minutes = Math.round(ms / 60000)
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`
  }
  if (minutes >= 1) return `${minutes} 分钟`
  return `${Math.max(0, Math.round(ms / 1000))} 秒`
}

export function hhmm(ts: number): string {
  const d = new Date(ts)
  return `${`${d.getHours()}`.padStart(2, '0')}:${`${d.getMinutes()}`.padStart(2, '0')}`
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function dateLabel(ts: number): string {
  const d = new Date(ts)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${WEEKDAYS[d.getDay()]}`
}

export function dateShort(ts: number): string {
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function timeRange(start: number, end: number): string {
  return `${hhmm(start)} – ${hhmm(end)}`
}

export function pct(value: number): string {
  return `${Math.round(value * 100)}%`
}

export function parseMinutes(text: string): number | null {
  const hour = text.match(/(\d+(?:\.\d+)?)\s*(?:个)?\s*(?:小时|钟头|hours?|hrs?|h)\b/i)
  if (hour) return Math.round(parseFloat(hour[1]) * 60)
  const min = text.match(/(\d+)\s*(?:分钟|分|minutes?|mins?|m)\b/i)
  if (min) return Math.round(parseFloat(min[1]))
  return null
}

export function firstName(name: string): string {
  return name.trim().slice(0, 1).toUpperCase()
}
