import type { IkApi } from '@shared/types'
import { createMockApi } from './mock'

const params = new URLSearchParams(window.location.search)
const mockView = params.get('mock')

/**
 * In the real app the preload script exposes `window.ik`. When the renderer is
 * opened straight in a browser (design work, screenshots) we fall back to a
 * mock built from the real engine.
 */
export const isMock = !window.ik || Boolean(mockView)

export const api: IkApi = window.ik && !mockView ? window.ik : createMockApi(mockView ?? 'cockpit')

export const initialView = params.get('view') ?? (mockView && mockView !== 'policy' ? mockView : 'cockpit')
export const initialMockView = mockView ?? ''
