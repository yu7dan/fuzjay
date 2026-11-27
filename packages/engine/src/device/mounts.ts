import type { ProjectId } from '@fuzjay/protocol'
import type { ProjectMount } from '../log/index.js'
import type { EnginePorts } from '../ports.js'
import { localPath, readJsonFile, writeJsonFile } from '../state/index.js'

export interface MountedProject extends ProjectMount {
  readonly name: string
}

interface DeviceFile {
  readonly v: 1
  readonly mounts: readonly MountedProject[]
}

const devicePath = (ports: EnginePorts): string => localPath(ports, 'device.json')

/** Projects this device keeps, and where. Device-local: every device picks its own paths. */
export async function listMounts(ports: EnginePorts): Promise<readonly MountedProject[]> {
  return (await readJsonFile<DeviceFile>(ports, devicePath(ports), { v: 1, mounts: [] })).mounts
}

export async function saveMount(ports: EnginePorts, mount: MountedProject): Promise<void> {
  const others = (await listMounts(ports)).filter((m) => m.id !== mount.id)
  await ports.fs.mkdirp(localPath(ports))
  await writeJsonFile(ports, devicePath(ports), { v: 1, mounts: [...others, mount] } satisfies DeviceFile)
}

export const findMount = async (ports: EnginePorts, id: ProjectId): Promise<MountedProject | undefined> =>
  (await listMounts(ports)).find((m) => m.id === id)
