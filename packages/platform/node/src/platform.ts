import { realpath } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import type { OsKind } from '@fuzjay/protocol'
import type { PlatformInfo } from '@fuzjay/contracts'

/** The host as the platform ports see it. */
export function createNodePlatform(): PlatformInfo {
  return {
    os: toOsKind(process.platform),
    homeDir: homedir(),
    tempDir: tmpdir(),
    realpath: (path) => realpathNative(path),
  }
}

function toOsKind(platform: string): OsKind {
  if (platform === 'darwin' || platform === 'win32') return platform
  return 'linux'
}

/** `fs.realpath.native` resolves symlinks with the OS implementation, so recorded paths match. */
function realpathNative(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    realpath.native(path, (error, resolved) => {
      if (error === null) resolve(resolved)
      else reject(error)
    })
  })
}
