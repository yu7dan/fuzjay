import { putChunk } from '../chunks/index.js'
import { recordLocal, type ProjectRuntime } from '../log/index.js'
import { takeSnapshot } from './snapshot.js'

/** Publish this device's uncommitted work if it changed since it was last published or applied. */
export async function publishWorkspace(rt: ProjectRuntime): Promise<boolean> {
  const snap = await takeSnapshot(rt)
  if (snap === null || snap.body.fingerprint === rt.state.workspace?.fingerprint) return false
  for (const bytes of snap.contents.values()) await putChunk(rt, bytes)
  const [event] = await recordLocal(rt, [{ type: 'workspace.snapshot', body: snap.body }])
  rt.state.workspace = { fingerprint: snap.body.fingerprint, hlc: event?.hlc ?? null }
  return true
}
