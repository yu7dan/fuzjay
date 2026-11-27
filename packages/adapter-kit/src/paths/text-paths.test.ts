import { describe, expect, it } from 'vitest'
import { createPathMapper } from './path-mapper.js'

const posix = createPathMapper({ os: 'darwin', project: '/Users/a/demo', home: '/Users/a' })
const win = createPathMapper({ os: 'win32', project: 'C:\\Users\\a\\demo', home: 'C:\\Users\\a' })

describe('paths mentioned in free text', () => {
  it.each([
    ['I am in /Users/a/demo now', 'I am in {project} now'],
    ['read /Users/a/demo/notes.txt.', 'read {project}/notes.txt.'],
    ['cwd is `/Users/a/demo`', 'cwd is `{project}`'],
    ['"/Users/a/demo"', '"{project}"'],
    ['see /Users/a/demo.', 'see {project}.'],
    ['config at /Users/a/.zshrc', 'config at {home}/.zshrc'],
  ])('portable: %s', (text, expected) => {
    expect(posix.toPortableText(text)).toBe(expected)
  })

  it.each(['/Users/a/demo2/x', '/Users/a/demo.txt', '/Users/a/demo-old', 'nothing here'])('leaves look-alikes alone: %s', (text) => {
    expect(posix.toPortableText(text)).toBe(text.startsWith('/Users/a/') ? text.replace('/Users/a', '{home}') : text)
  })

  it('round-trips through another device', () => {
    const text = 'Opened /Users/a/demo/src/app.ts in /Users/a/demo'
    const portable = posix.toPortableText(text)
    expect(win.toNativeText(portable)).toBe('Opened C:\\Users\\a\\demo/src/app.ts in C:\\Users\\a\\demo')
  })

  it('matches Windows roots case-insensitively', () => {
    expect(win.toPortableText('dir c:\\users\\A\\Demo\\x')).toBe('dir {project}\\x')
  })
})
