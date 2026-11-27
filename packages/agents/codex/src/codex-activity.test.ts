import { describe, expect, it } from 'vitest'
import { describeRecord } from './codex-activity.js'

const responseItem = (payload: Record<string, unknown>): string =>
  JSON.stringify({ timestamp: '2026-11-28T09:08:09.000Z', type: 'response_item', payload })
const eventMsg = (payload: Record<string, unknown>): string =>
  JSON.stringify({ timestamp: '2026-11-28T09:08:09.000Z', type: 'event_msg', payload })

describe('Codex activity', () => {
  it('reads user and assistant messages as prompt and reply', () => {
    expect(
      describeRecord(
        responseItem({
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: 'Fix the failing sync test' }],
        }),
      ),
    ).toEqual({ kind: 'prompt', text: 'Fix the failing sync test' })
    expect(
      describeRecord(
        responseItem({
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: 'I will rerun it first.' }],
        }),
      ),
    ).toEqual({ kind: 'reply', text: 'I will rerun it first.' })
  })

  it('keeps the first conversational part and skips injected context blocks', () => {
    const record = responseItem({
      type: 'message',
      role: 'user',
      content: [
        {
          type: 'input_text',
          text: '<environment_context>\n<cwd>/work/demo</cwd>\n</environment_context>',
        },
        { type: 'input_text', text: 'Now update the changelog' },
      ],
    })
    expect(describeRecord(record)).toEqual({ kind: 'prompt', text: 'Now update the changelog' })
  })

  it('reads a user_message event as a prompt and ignores injected ones', () => {
    expect(describeRecord(eventMsg({ type: 'user_message', message: 'Ship it' }))).toEqual({
      kind: 'prompt',
      text: 'Ship it',
    })
    expect(
      describeRecord(
        eventMsg({
          type: 'user_message',
          message: '<user_instructions>be nice</user_instructions>',
        }),
      ),
    ).toBeNull()
  })

  it('reads shell calls with an array or string command', () => {
    expect(
      describeRecord(
        responseItem({
          type: 'function_call',
          name: 'shell',
          arguments: JSON.stringify({
            command: ['bash', '-lc', 'pnpm test'],
            workdir: '/work/demo',
          }),
        }),
      ),
    ).toEqual({ kind: 'command', text: 'bash -lc pnpm test' })
    expect(
      describeRecord(
        responseItem({
          type: 'function_call',
          name: 'shell',
          arguments: JSON.stringify({ command: 'pnpm lint' }),
        }),
      ),
    ).toEqual({ kind: 'command', text: 'pnpm lint' })
  })

  it('reads apply_patch calls as an edit of the first file in the patch', () => {
    const patch = [
      '*** Begin Patch',
      '*** Update File: src/app.ts',
      '@@',
      '-old',
      '+new',
      '*** Add File: src/new.test.ts',
      '+test',
      '*** End Patch',
    ].join('\n')
    expect(
      describeRecord(
        responseItem({
          type: 'function_call',
          name: 'apply_patch',
          arguments: JSON.stringify({ input: patch }),
        }),
      ),
    ).toEqual({ kind: 'edit', text: 'src/app.ts' })
  })

  it('returns null for bookkeeping, unsupported tools and malformed input', () => {
    expect(
      describeRecord(JSON.stringify({ type: 'session_meta', payload: { id: 'x', cwd: '/work' } })),
    ).toBeNull()
    expect(
      describeRecord(responseItem({ type: 'function_call', name: 'web_search', arguments: '{}' })),
    ).toBeNull()
    expect(
      describeRecord(responseItem({ type: 'message', role: 'system', content: [] })),
    ).toBeNull()
    expect(describeRecord('raw line')).toBeNull()
    expect(describeRecord('')).toBeNull()
  })

  it('collapses whitespace and clips long text', () => {
    const long = `a\n\n${'b'.repeat(300)}`
    const item = describeRecord(eventMsg({ type: 'user_message', message: long }))
    expect(item?.text.length).toBe(160)
    expect(item?.text.endsWith('…')).toBe(true)
  })
})
