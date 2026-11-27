type Platform = 'darwin' | 'win32' | 'linux'

const COMMANDS: Readonly<Record<string, Readonly<Record<Platform, string>>>> = {
  node: { darwin: 'brew install node', win32: 'winget install OpenJS.NodeJS', linux: 'apt install nodejs' },
  python: { darwin: 'brew install python', win32: 'winget install Python.Python.3', linux: 'apt install python3' },
  go: { darwin: 'brew install go', win32: 'winget install GoLang.Go', linux: 'apt install golang-go' },
  git: { darwin: 'brew install git', win32: 'winget install Git.Git', linux: 'apt install git' },
  rust: { darwin: 'brew install rustup', win32: 'winget install Rustlang.Rustup', linux: 'apt install rustup' },
  pnpm: { darwin: 'brew install pnpm', win32: 'winget install pnpm.pnpm', linux: 'apt install pnpm' },
  yarn: { darwin: 'brew install yarn', win32: 'winget install Yarn.Yarn', linux: 'apt install yarn' },
}

const platformOf = (value: string): Platform | null =>
  value === 'darwin' || value === 'win32' || value === 'linux' ? value : null

/** `>=20.11` and `v20.11.0` both pin major 20; mise can install that. */
const majorOf = (wanted: string): string | null => /(\d+)/.exec(wanted)?.[1] ?? null

const genericHint = (name: string, platform: Platform | null): string => {
  if (platform === 'darwin') return `brew install ${name}`
  if (platform === 'win32') return `winget install ${name}`
  if (platform === 'linux') return `apt install ${name}`
  return `Install ${name} and make sure it is on your PATH.`
}

/** A command that installs `name` on this OS; pinned Node or Python use mise. */
export function installHint(name: string, wanted: string | null, platform: string): string {
  const major = wanted === null ? null : majorOf(wanted)
  if ((name === 'node' || name === 'python') && major !== null) return `mise use ${name}@${major}`
  const os = platformOf(platform)
  const known = os === null ? undefined : COMMANDS[name]?.[os]
  return known ?? genericHint(name, os)
}
