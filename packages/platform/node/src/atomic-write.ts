import { rename, rm, writeFile } from 'node:fs/promises'

/**
 * Write through a temp file in the same directory, then rename over the target, so readers
 * only ever see the old content or the new one. `mode` is applied when the temp file is created.
 */
export async function writeFileAtomic(
  path: string,
  data: Uint8Array,
  mode?: number,
): Promise<void> {
  const temp = `${path}.fj-tmp-${Math.random().toString(36).slice(2)}`
  await writeFile(temp, data, mode === undefined ? undefined : { mode })
  try {
    await rename(temp, path)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}
