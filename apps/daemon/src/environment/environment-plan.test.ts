import { describe, expect, it } from 'vitest'
import { buildEnvironmentPlan } from './environment-plan.js'
import type { RequirementDraft } from './requirements-infer.js'

const drafts: readonly RequirementDraft[] = [
  { name: 'node', wanted: '>=20', source: 'package.json engines.node' },
  { name: 'python', wanted: '3.12', source: '.python-version' },
  { name: 'go', wanted: '>=1.22', source: 'go.mod' },
  { name: 'git', wanted: null, source: 'every project' },
  { name: 'deno', wanted: 'lts/iron', source: 'mise.toml' },
]

const installed: Readonly<Record<string, string | null>> = {
  node: '20.11.0',
  python: null,
  go: '1.21.0',
  git: '2.39.3',
  deno: '1.40.0',
}

const fakeToolVersion = (tool: string): Promise<string | null> => Promise.resolve(installed[tool] ?? null)

describe('buildEnvironmentPlan', () => {
  it('marks satisfaction, names the source, and offers an install hint only when missing', async () => {
    const plan = await buildEnvironmentPlan(drafts, 'darwin', fakeToolVersion)
    const byName = new Map(plan.requirements.map((r) => [r.name, r]))
    expect(byName.get('node')).toMatchObject({ found: '20.11.0', ok: true, source: 'package.json engines.node' })
    expect(byName.get('node')?.install).toBeUndefined()
    expect(byName.get('python')).toMatchObject({ found: null, ok: false, install: 'mise use python@3' })
    expect(byName.get('go')).toMatchObject({ found: '1.21.0', ok: false, install: 'brew install go' })
    expect(byName.get('git')).toMatchObject({ found: '2.39.3', ok: true })
    expect(byName.get('deno')).toMatchObject({ found: '1.40.0', ok: true })
  })

  it('uses OS-specific commands for unpinned tools', async () => {
    const plan = await buildEnvironmentPlan([{ name: 'go', wanted: '>=1.22', source: 'go.mod' }], 'win32', fakeToolVersion)
    expect(plan.requirements[0]?.install).toBe('winget install GoLang.Go')
  })
})
