/// <reference types="vite/client" />
import type { IkApi } from '@shared/types'

declare global {
  interface Window {
    ik?: IkApi
  }
}

export {}
