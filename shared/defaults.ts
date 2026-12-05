import type { Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  monitoring: true,
  gateEnabled: true,
  overlayAutoDismissSec: 20,
  launchAtLogin: false,
  notifyOnEnd: true,
  llm: {
    enabled: false,
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini'
  },
  globalAllowlist: []
}
