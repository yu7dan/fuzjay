import { createContext, useContext, type ReactNode } from 'react'
import type { DaemonStatus, DeviceInfo, MountedProjectInfo, AvailableProjectInfo } from '@fuzjay/api/methods'
import { useApi } from '../data/use-api'
import type { Route } from '../data/route'

/** What every screen of a window needs: the account's devices and projects, the daemon status, navigation. */
export interface Shared {
  readonly status: DaemonStatus | undefined
  readonly connected: boolean
  readonly devices: readonly DeviceInfo[]
  readonly mounted: readonly MountedProjectInfo[]
  readonly available: readonly AvailableProjectInfo[]
  readonly go: (route: Route) => void
  readonly refresh: () => void
}

const Ctx = createContext<Shared | null>(null)

export function useShared(): Shared {
  const value = useContext(Ctx)
  if (value === null) throw new Error('useShared outside <SharedProvider>')
  return value
}

export function SharedProvider({ go, children }: { go: (route: Route) => void; children: ReactNode }): React.JSX.Element {
  const status = useApi('status', {}, 4000)
  const devices = useApi('devices.list', {}, 8000)
  const projects = useApi('projects.list', {}, 6000)
  const value: Shared = {
    status: status.data,
    connected: status.error === undefined && status.data !== undefined,
    devices: devices.data ?? [],
    mounted: projects.data?.mounted ?? [],
    available: projects.data?.available ?? [],
    go,
    refresh: () => {
      status.refresh()
      devices.refresh()
      projects.refresh()
    },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
