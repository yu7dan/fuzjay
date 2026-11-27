import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/** A tool the project asks for, before this device is consulted. */
export interface RequirementDraft {
  readonly name: string
  readonly wanted: string | null
  /** The file and key the requirement came from. */
  readonly source: string
}

interface PackageJson {
  readonly engines?: Record<string, unknown>
  readonly packageManager?: unknown
}

const REQUIRES_PYTHON = /^\s*requires-python\s*=\s*["']([^"']+)["']/m
const GO_VERSION = /^\s*go\s+(\d+(?:\.\d+){1,2})\s*$/m
const TOML_CHANNEL = /^\s*channel\s*=\s*["']([^"']+)["']/m

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

function firstLine(text: string): string | null {
  return text.split('\n').map((line) => line.trim()).find((line) => line !== '' && !line.startsWith('#')) ?? null
}

function plainDrafts(name: string, text: string | null, source: string): RequirementDraft[] {
  if (text === null) return []
  const wanted = firstLine(text)
  return wanted === null ? [] : [{ name, wanted, source }]
}

function packageManagerDraft(value: unknown): RequirementDraft | null {
  if (typeof value !== 'string' || value === '') return null
  const at = value.lastIndexOf('@')
  if (at <= 0) return null
  const version = value.slice(at + 1).split('+')[0] ?? ''
  return version === '' ? null : { name: value.slice(0, at), wanted: version, source: 'package.json packageManager' }
}

function packageJsonDrafts(text: string): RequirementDraft[] {
  let data: PackageJson
  try {
    data = JSON.parse(text) as PackageJson
  } catch {
    return []
  }
  const drafts: RequirementDraft[] = []
  const node = data.engines?.node
  if (typeof node === 'string' && node !== '') drafts.push({ name: 'node', wanted: node, source: 'package.json engines.node' })
  const manager = packageManagerDraft(data.packageManager)
  if (manager !== null) drafts.push(manager)
  return drafts
}

function pyprojectDrafts(text: string): RequirementDraft[] {
  const wanted = REQUIRES_PYTHON.exec(text)?.[1]
  return wanted === undefined ? [] : [{ name: 'python', wanted, source: 'pyproject.toml requires-python' }]
}

function goModDrafts(text: string): RequirementDraft[] {
  const wanted = GO_VERSION.exec(text)?.[1]
  return wanted === undefined ? [] : [{ name: 'go', wanted, source: 'go.mod' }]
}

function rustDrafts(toolchain: string | null, toolchainToml: string | null): RequirementDraft[] {
  const fromToml = toolchainToml === null ? undefined : TOML_CHANNEL.exec(toolchainToml)?.[1]
  if (fromToml !== undefined) return [{ name: 'rust', wanted: fromToml, source: 'rust-toolchain.toml channel' }]
  return plainDrafts('rust', toolchain, 'rust-toolchain')
}

function miseTomlDrafts(text: string): RequirementDraft[] {
  const drafts: RequirementDraft[] = []
  let inTools = false
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('[')) {
      inTools = line === '[tools]'
      continue
    }
    const separator = line.indexOf('=')
    if (!inTools || line === '' || line.startsWith('#') || separator < 0) continue
    const wanted = line.slice(separator + 1).replace(/#.*$/, '').trim().replace(/^["']|["']$/g, '')
    if (wanted !== '') drafts.push({ name: line.slice(0, separator).trim(), wanted, source: 'mise.toml' })
  }
  return drafts
}

function toolVersionsDrafts(text: string): RequirementDraft[] {
  const drafts: RequirementDraft[] = []
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim()
    if (line === '') continue
    const [name, wanted] = line.split(/\s+/)
    if (name !== undefined && wanted !== undefined) drafts.push({ name, wanted, source: '.tool-versions' })
  }
  return drafts
}

function uniqueByName(drafts: readonly RequirementDraft[]): RequirementDraft[] {
  const seen = new Set<string>()
  const out: RequirementDraft[] = []
  for (const draft of drafts) {
    if (seen.has(draft.name)) continue
    seen.add(draft.name)
    out.push(draft)
  }
  return out
}

const gitDraft: RequirementDraft = { name: 'git', wanted: null, source: 'every project' }

/** Read the mounted project root (read-only) and collect the tools it asks for. */
export async function inferRequirements(root: string): Promise<readonly RequirementDraft[]> {
  const file = (name: string): Promise<string | null> => readText(join(root, name))
  const [pkg, nvmrc, nodeVersion, python, pyproject, goMod, rust, rustToml, mise, tools] = await Promise.all([
    file('package.json'),
    file('.nvmrc'),
    file('.node-version'),
    file('.python-version'),
    file('pyproject.toml'),
    file('go.mod'),
    file('rust-toolchain'),
    file('rust-toolchain.toml'),
    file('mise.toml'),
    file('.tool-versions'),
  ])
  const collected: RequirementDraft[] = [
    ...(pkg === null ? [] : packageJsonDrafts(pkg)),
    ...plainDrafts('node', nvmrc, '.nvmrc'),
    ...plainDrafts('node', nodeVersion, '.node-version'),
    ...plainDrafts('python', python, '.python-version'),
    ...(pyproject === null ? [] : pyprojectDrafts(pyproject)),
    ...(goMod === null ? [] : goModDrafts(goMod)),
    ...rustDrafts(rust, rustToml),
    ...(mise === null ? [] : miseTomlDrafts(mise)),
    ...(tools === null ? [] : toolVersionsDrafts(tools)),
  ]
  return [...uniqueByName(collected), gitDraft]
}
