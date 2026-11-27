import type { TailCursor } from '@fuzjay/adapter-kit'
import type { ChunkId, ProjectId, RecordId, SegmentHash } from '@fuzjay/protocol'
import type { EnginePorts } from '../ports.js'
import { localPath, readJsonFile, writeJsonFile } from './local-files.js'

/** Capture/restore bookkeeping for one local session file. */
export interface SessionState {
  readonly file: string
  readonly cursor: TailCursor | null
  /** ID of the last record in the local file: the device's position on the session graph. */
  readonly tip: RecordId | null
  readonly declared: boolean
  /** Remote branches that diverge from the local one (shown to the user, never forced in). */
  readonly divergentTips: readonly RecordId[]
  /** Modification time right after Fuzjay's own last write: that write is not agent activity. */
  readonly ownWriteMtimeMs?: number
}

/** The workspace state this device last published or applied (its "synced" point). */
export interface WorkspaceSyncState {
  readonly fingerprint: string
  readonly hlc: string | null
}

/** Device-local cache for one project. Never synced; safe to delete. */
export interface ProjectState {
  readonly v: 1
  workspace?: WorkspaceSyncState
  /** Last synced version of each agent file (`agent/path` → chunk ID, `null` once deleted). */
  agentFiles?: Record<string, ChunkId | null>
  /** Verified end of each remote device's chain. */
  remotes: Record<string, { readonly lastSeq: number; readonly hash: SegmentHash }>
  sessions: Record<string, SessionState>
}

const empty = (): ProjectState => ({ v: 1, remotes: {}, sessions: {} })
const statePath = (ports: EnginePorts, project: ProjectId): string => localPath(ports, 'projects', project, 'state.json')

export const loadProjectState = (ports: EnginePorts, project: ProjectId): Promise<ProjectState> =>
  readJsonFile(ports, statePath(ports, project), empty())

export const saveProjectState = (ports: EnginePorts, project: ProjectId, state: ProjectState): Promise<void> =>
  writeJsonFile(ports, statePath(ports, project), state)
