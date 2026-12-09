import type { AppInfo, Category } from '../../shared/types'

/**
 * A tiny, offline catalogue of the apps that actually eat attention on a Mac.
 * Matching is done on bundle id first, then on the display name, so it works
 * for both `/Applications` installs and renamed copies.
 */

export const CATEGORY_LABELS: Record<Category, string> = {
  focus: '工作台',
  comms: '即时通讯',
  social: '社交信息流',
  video: '视频娱乐',
  shopping: '购物',
  news: '资讯',
  reference: '资料查阅',
  system: '系统',
  unknown: '未分类'
}

/**
 * Apps that mean "I am in a call right now". While one of these is frontmost
 * the gate stays silent: interrupting a meeting is the one interruption the
 * user cannot undo.
 */
const MEETING_BUNDLES = [
  'us.zoom.xos',
  'com.tencent.meeting',
  'com.tencent.tenmeeting',
  'com.apple.FaceTime',
  'com.microsoft.teams2',
  'com.microsoft.teams',
  'com.cisco.webex.meeting',
  'com.bytedance.meeting',
  'com.feishu.meeting',
  'com.google.Chrome.app.zoom',
  'com.hnc.Discord'
]

/** Browsers are the one category where "which app" says nothing about "which page". */
export function isBrowserApp(bundleId: string): boolean {
  return [
    'com.apple.Safari',
    'com.google.Chrome',
    'org.mozilla.firefox',
    'com.microsoft.edgemac',
    'com.brave.Browser',
    'company.thebrowser.Browser',
    'com.arc.Browser'
  ].some((id) => bundleId === id || bundleId.startsWith(`${id}.`))
}

export function isMeetingApp(bundleId: string, name = ''): boolean {
  if (bundleId && MEETING_BUNDLES.some((id) => bundleId === id || bundleId.startsWith(`${id}.`))) {
    return true
  }
  return /zoom|meeting|webex|teams|face time|facetime|腾讯会议|飞书会议/i.test(name)
}

interface CatalogEntry {
  match: string[]
  name: string
  category: Category
}

const CATALOG: CatalogEntry[] = [
  // Work surfaces
  { match: ['com.apple.Terminal', 'com.googlecode.iterm2', 'dev.warp.Warp-Stable', 'com.mitchellh.ghostty'], name: '终端', category: 'focus' },
  { match: ['com.microsoft.VSCode', 'com.apple.dt.Xcode', 'com.jetbrains.', 'com.sublimetext', 'com.todesktop.', 'com.cursor.Cursor', 'dev.zed.Zed'], name: '编辑器', category: 'focus' },
  { match: ['com.apple.finder'], name: '访达', category: 'system' },
  { match: ['com.apple.Preview', 'com.apple.Photos'], name: '预览', category: 'focus' },
  // Office suites ship a bundle id per build: WPS is `com.kingsoft.wpsoffice.mac`
  // on current macOS builds, `com.kingsoft.wpsoffice` on older ones. An exact
  // match would leave the .mac variant unclassified and gate it as unknown.
  { match: ['com.apple.iWork.Pages', 'com.apple.iWork.Numbers', 'com.apple.iWork.Keynote', 'com.microsoft.Word', 'com.microsoft.Excel', 'com.microsoft.Powerpoint', 'com.kingsoft.wpsoffice', 'com.kingsoft.wpsoffice.', 'com.kingsoft.office.', 'com.electron.wps'], name: '文档', category: 'focus' },
  // AI assistants are part of the workbench now: writing a deck or a diff
  // alternates between the document and the assistant, and gating that switch
  // would interrupt the exact flow the session is trying to protect.
  { match: ['com.workbuddy.', 'com.openai.chat', 'com.anthropic.claudefordesktop', 'ai.perplexity.', 'com.exdoubao.', 'com.microsoft.copilot'], name: 'AI 助手', category: 'focus' },
  { match: ['com.figma.Desktop', 'com.bohemiancoding.sketch3', 'com.adobe.', 'com.linear'], name: '设计', category: 'focus' },
  { match: ['notion.id', 'md.obsidian', 'com.evernote', 'com.apple.Notes', 'com.logseq'], name: '笔记', category: 'focus' },
  { match: ['com.apple.mail', 'com.microsoft.Outlook', 'com.readdle.smartemail'], name: '邮件', category: 'comms' },

  // Browsers — neutral by default, treated as reference
  { match: ['com.apple.Safari', 'com.google.Chrome', 'org.mozilla.firefox', 'com.microsoft.edgemac', 'com.brave.Browser', 'company.thebrowser.Browser', 'com.arc.Browser'], name: '浏览器', category: 'reference' },

  // Communication
  { match: ['com.tencent.xinWeChat', 'com.tencent.WeChat'], name: '微信', category: 'comms' },
  { match: ['com.tencent.qq'], name: 'QQ', category: 'comms' },
  { match: ['com.bytedance.lark', 'com.electron.lark', 'com.larksuite.', 'com.tencent.wecom'], name: '飞书/企微', category: 'comms' },
  { match: ['com.alibaba.DingTalk', 'com.dingtalk.'], name: '钉钉', category: 'comms' },
  { match: ['com.tinyspeck.slackmacgap'], name: 'Slack', category: 'comms' },
  { match: ['ru.keepcoder.Telegram', 'com.apple.MobileSMS', 'com.hnc.Discord', 'com.microsoft.teams'], name: '即时消息', category: 'comms' },
  { match: ['com.apple.FaceTime', 'us.zoom.xos', 'com.tencent.meeting', 'com.microsoft.teams2'], name: '会议', category: 'comms' },

  // Social feeds
  { match: ['com.zhiliaoapp.musically', 'com.ss.iphone.ugc.Aweme'], name: '抖音', category: 'video' },
  { match: ['tv.danmaku.bili', 'com.bilibili.', 'com.google.Chrome.app.bilibili'], name: '哔哩哔哩', category: 'video' },
  { match: ['com.tencent.videolite', 'com.tencent.QQVideo', 'com.iqiyi.', 'com.youku.', 'com.netflix.', 'com.amazon.aiv.AIVApp'], name: '长视频', category: 'video' },
  { match: ['com.apple.Music', 'com.spotify.client'], name: '音乐', category: 'video' },
  { match: ['com.zhihu.', 'com.weibo.', 'com.xingin.', 'com.tencent.xinWeChat.Moments'], name: '社交信息流', category: 'social' },
  { match: ['com.atebits.Tweetie2', 'com.twitter.', 'com.reddit.', 'com.linkedin.', 'com.facebook.'], name: '社交信息流', category: 'social' },

  // Shopping
  { match: ['com.taobao.taobao4mac', 'com.alibaba.taobao', 'com.jd.', 'com.pinduoduo.', 'com.xianyu.', 'com.amazon.', 'com.ebay.'], name: '购物', category: 'shopping' },

  // News
  { match: ['com.apple.news', 'com.tencent.news', 'com.netease.news', 'com.ss.news', 'com.flipboard.'], name: '资讯', category: 'news' },

  // System / utilities that should never be gated
  { match: ['com.apple.systempreferences', 'com.apple.ActivityMonitor', 'com.apple.SystemUIServer', 'com.apple.dock', 'com.apple.controlcenter', 'com.apple.loginwindow', 'com.apple.notificationcenterui'], name: '系统', category: 'system' },
  { match: ['com.apple.ScreenSaver.Engine', 'com.apple.SecurityAgent'], name: '系统', category: 'system' },
  { match: ['com.apple.quicklook.QuickLookUIService', 'com.apple.appkit.xpc.openAndSavePanelService'], name: '系统', category: 'system' }
]

const OWN_BUNDLE_IDS = new Set(['com.intentkeeper.app', 'com.intentkeeper.overlay'])

export function isSelf(bundleId: string, name: string): boolean {
  if (OWN_BUNDLE_IDS.has(bundleId)) return true
  return name === 'Intent Keeper' || name === 'intent-keeper'
}

function lookup(bundleId: string, name: string): CatalogEntry | undefined {
  return CATALOG.find((entry) =>
    entry.match.some((m) =>
      m.endsWith('.') ? bundleId.startsWith(m) : bundleId === m || name === entry.name
    )
  )
}

export function describeApp(bundleId: string, name: string): AppInfo {
  const entry = lookup(bundleId, name)
  if (entry) {
    return {
      name: entry.name === name ? name : name || entry.name,
      bundleId,
      category: entry.category,
      label: CATEGORY_LABELS[entry.category],
      ambiguous: isBrowserApp(bundleId)
    }
  }
  return {
    name: name || bundleId,
    bundleId,
    category: 'unknown',
    label: CATEGORY_LABELS.unknown
  }
}

/**
 * One allowlist entry can be written three ways, because the user types what
 * they happen to know:
 *
 *  - the name they see in the Dock:  `WPS Office`
 *  - an exact bundle id:             `com.workbuddy.workbuddy-ai`
 *  - a bundle id family:             `com.kingsoft.wpsoffice` (covers `.mac`)
 *
 * Matching the exact bundle id alone made the settings field silently useless:
 * a name never matched, and a family prefix never matched either, so the app
 * kept gating while the user believed it was allowed. A silently ignored
 * allowlist is worse than no allowlist.
 */
export function allowlistMatches(entry: string, app: { bundleId: string; name: string }): boolean {
  const value = entry.trim().toLowerCase().replace(/\.$/, '')
  if (!value) return false
  const bundleId = app.bundleId.toLowerCase()
  if (bundleId === value) return true
  if (bundleId.startsWith(`${value}.`)) return true
  return app.name.trim().toLowerCase() === value
}

export function isAllowlisted(entries: string[], app: { bundleId: string; name: string }): boolean {
  return entries.some((entry) => allowlistMatches(entry, app))
}

/** Apps we can show in the policy card even before the user opens them. */
export const SAMPLE_APPS: Record<string, string[]> = {
  comms: ['微信', '飞书', 'Slack'],
  social: ['微博', '小红书', 'X'],
  video: ['哔哩哔哩', '抖音', 'Netflix'],
  shopping: ['淘宝', '京东'],
  news: ['Apple News', '知乎'],
  reference: ['Safari', 'Chrome'],
  focus: ['编辑器', '终端', 'WPS', 'AI 助手'],
  system: ['访达'],
  unknown: []
}
