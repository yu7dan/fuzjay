import type { EnvironmentPlan, Requirement } from '@fuzjay/api'
import { installHint } from './install-hints.js'
import { inferRequirements, type RequirementDraft } from './requirements-infer.js'
import { defaultToolVersion, type ToolVersion } from './tool-version.js'
import { isVersionSatisfied } from './version-check.js'

/**
 * Compare each requirement with this device. The runner is injected so tests never depend on
 * which tools happen to be installed.
 */
export async function buildEnvironmentPlan(
  drafts: readonly RequirementDraft[],
  platform: string,
  toolVersion: ToolVersion,
): Promise<EnvironmentPlan> {
  const requirements: Requirement[] = []
  for (const draft of drafts) {
    const found = await toolVersion(draft.name)
    const verdict = draft.wanted === null || found === null ? null : isVersionSatisfied(draft.wanted, found)
    const ok = verdict ?? found !== null
    const requirement: Requirement = { name: draft.name, wanted: draft.wanted, found, ok, source: draft.source }
    requirements.push(ok ? requirement : { ...requirement, install: installHint(draft.name, draft.wanted, platform) })
  }
  return { requirements }
}

/** Read the mounted project root and report what this device still needs. */
export async function projectEnvironment(
  root: string,
  platform: string,
  toolVersion: ToolVersion = defaultToolVersion,
): Promise<EnvironmentPlan> {
  return buildEnvironmentPlan(await inferRequirements(root), platform, toolVersion)
}
