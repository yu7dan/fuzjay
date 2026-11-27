import { utf8Decode, utf8Encode, type DecodedEvent, type ProjectId } from '@fuzjay/protocol'
import { decodeEvent } from '@fuzjay/protocol'
import type { EnginePorts } from '../ports.js'
import { localPath } from './local-files.js'

/**
 * Every event this device knows for a project (its own and everyone else's), one JSON per line.
 * A device-local copy for fast folding; the signed segments in storage stay the source of truth.
 */
const logPath = (ports: EnginePorts, project: ProjectId): string => localPath(ports, 'projects', project, 'events.jsonl')

export const eventKey = (e: DecodedEvent): string => `${e.device}:${String(e.seq)}`

export async function readEventLog(ports: EnginePorts, project: ProjectId): Promise<DecodedEvent[]> {
  const bytes = await ports.fs.readFile(logPath(ports, project))
  if (bytes === null) return []
  const events: DecodedEvent[] = []
  for (const line of utf8Decode(bytes).split('\n')) {
    if (line.trim() === '') continue
    const decoded = decodeEvent(JSON.parse(line))
    if (decoded.ok) events.push(decoded.value)
  }
  return events
}

/** Append events not already known (by device and sequence number). Returns the ones added. */
export async function appendEventLog(
  ports: EnginePorts,
  project: ProjectId,
  known: DecodedEvent[],
  incoming: readonly DecodedEvent[],
): Promise<readonly DecodedEvent[]> {
  const seen = new Set(known.map(eventKey))
  const fresh = incoming.filter((e) => !seen.has(eventKey(e)) && seen.add(eventKey(e)))
  if (fresh.length === 0) return fresh
  await ports.fs.mkdirp(localPath(ports, 'projects', project))
  await ports.fs.appendFile(logPath(ports, project), utf8Encode(fresh.map((e) => JSON.stringify(e)).join('\n') + '\n'))
  known.push(...fresh)
  return fresh
}
