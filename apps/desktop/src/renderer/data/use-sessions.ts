import { useEffect, useState } from 'react'
import type { MountedProjectInfo, SessionInfo } from '@fuzjay/api/methods'
import { bridge } from './bridge'

export interface ProjectSession {
  readonly project: MountedProjectInfo
  readonly session: SessionInfo
}

/** Every session of every mounted project, most recent first. Polls; live push comes later. */
export function useAllSessions(projects: readonly MountedProjectInfo[], everyMs = 6000): readonly ProjectSession[] {
  const [all, setAll] = useState<readonly ProjectSession[]>([])
  const key = projects.map((p) => p.id).join(',')
  useEffect(() => {
    let live = true
    const load = async (): Promise<void> => {
      const lists = await Promise.all(projects.map(async (project) => {
        const r = await bridge.call('sessions.list', { projectId: project.id })
        return r.ok ? r.value.map((session) => ({ project, session })) : []
      }))
      if (live) setAll(lists.flat().sort((a, b) => (b.session.lastAtMs ?? 0) - (a.session.lastAtMs ?? 0)))
    }
    void load()
    const timer = setInterval(() => void load(), everyMs)
    return () => {
      live = false
      clearInterval(timer)
    }
    // `projects` is represented by `key`: same IDs, same subscription.
  }, [key, everyMs])
  return all
}
