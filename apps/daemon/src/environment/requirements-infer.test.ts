import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { inferRequirements } from './requirements-infer.js'

let base: string

async function fixture(name: string, files: Readonly<Record<string, string>>): Promise<string> {
  const dir = join(base, name)
  await mkdir(dir, { recursive: true })
  for (const [file, text] of Object.entries(files)) await writeFile(join(dir, file), text)
  return dir
}

const FULL_PROJECT: Readonly<Record<string, string>> = {
  'package.json': JSON.stringify({ engines: { node: '>=20' }, packageManager: 'pnpm@9.1.0' }),
  '.nvmrc': '22.1.0\n',
  '.python-version': '3.12.1\n',
  'pyproject.toml': '[project]\nrequires-python = ">=3.10"\n',
  'go.mod': 'module example.com/demo\n\ngo 1.22\n',
  'rust-toolchain.toml': '[toolchain]\nchannel = "1.75.0"\n',
  'mise.toml': '[tools]\nnode = "20"\nruby = "3.3"\n',
  '.tool-versions': 'java 21\n',
}

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'fuzjay-env-infer-'))
})

afterAll(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('inferRequirements', () => {
  it('reads every supported source, takes the first mention of a tool, and always asks for git', async () => {
    const root = await fixture('full', FULL_PROJECT)
    const drafts = await inferRequirements(root)
    expect(drafts.map((d) => d.name)).toEqual(['node', 'pnpm', 'python', 'go', 'rust', 'ruby', 'java', 'git'])
    const byName = new Map(drafts.map((d) => [d.name, d]))
    expect(byName.get('node')).toMatchObject({ wanted: '>=20', source: 'package.json engines.node' })
    expect(byName.get('pnpm')).toMatchObject({ wanted: '9.1.0', source: 'package.json packageManager' })
    expect(byName.get('python')).toMatchObject({ wanted: '3.12.1', source: '.python-version' })
    expect(byName.get('go')).toMatchObject({ wanted: '1.22', source: 'go.mod' })
    expect(byName.get('rust')).toMatchObject({ wanted: '1.75.0', source: 'rust-toolchain.toml channel' })
    expect(byName.get('ruby')).toMatchObject({ wanted: '3.3', source: 'mise.toml' })
    expect(byName.get('java')).toMatchObject({ wanted: '21', source: '.tool-versions' })
    expect(byName.get('git')).toMatchObject({ wanted: null, source: 'every project' })
  })

  it('falls back to plain version files when package files are absent', async () => {
    const root = await fixture('plain', {
      '.nvmrc': 'v18.19.0\n',
      'rust-toolchain': '1.70.0\n',
      '.python-version': '# comment\n3.9\n',
    })
    const drafts = await inferRequirements(root)
    expect(drafts.map((d) => [d.name, d.wanted])).toEqual([
      ['node', 'v18.19.0'],
      ['python', '3.9'],
      ['rust', '1.70.0'],
      ['git', null],
    ])
  })

  it('ignores a broken package.json and still reports git', async () => {
    const root = await fixture('broken', { 'package.json': '{ not json' })
    expect(await inferRequirements(root)).toEqual([{ name: 'git', wanted: null, source: 'every project' }])
  })
})
