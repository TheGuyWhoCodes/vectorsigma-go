import type { DashboardApi } from '@shared/types'

declare global {
  interface Window {
    dashboard: DashboardApi
  }
}

declare module 'react' {
  interface CSSProperties {
    [variable: `--${string}`]: string | number
  }
}
