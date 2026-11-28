// Fuzjay · structure check
// Structural rules that ESLint cannot cover are checked here:
//   - source files over 250 lines: warning; over 400 lines: error (double safety net with ESLint)
//   - more than 10 source files in one directory: error
//   - banned file names (utils / helpers / common / misc / manager): error
//   - src/index.ts may only re-export: error
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'

const ROOTS = ['packages', 'apps']
const SOFT_LINES = 250
const HARD_LINES = 400
const MAX_FILES_PER_DIR = 10
const BANNED_NAMES = /^(utils?|helpers?|common|misc|manager)(\.|$)/
const IGNORED_ENTRIES = new Set(['node_modules', 'dist', 'coverage'])
const isSource = (f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !f.endsWith('.test.ts') && !f.endsWith('.d.ts')
const isTest = (f) => f.endsWith('.test.ts')
// CJK ideographs, CJK punctuation and full-width forms. Source code is English; user-facing strings live in i18n locale files.
const CJK = /[\u3000-\u303f\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/
const LOCALE_DIR = /\/(i18n|locales)\//
const shouldSkip = (name) => name.startsWith('.') || IGNORED_ENTRIES.has(name)

const findings = []
const report = (level, file, message) => findings.push({ level, file: relative('.', file), message })
/** Normalize to forward slashes so path checks behave the same on Windows and macOS / Linux. */
const posix = (p) => p.split(sep).join('/')

function codeLines(text) {
  return text.split('\n').filter((l) => {
    const t = l.trim()
    return t !== '' && !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*')
  }).length
}

function checkLanguage(file, text) {
  if (LOCALE_DIR.test(posix(file))) return
  const line = text.split('\n').findIndex((l) => CJK.test(l))
  if (line >= 0) report('error', file, `line ${line + 1}: non-English text in source; user-facing strings belong in i18n locale files`)
}

function checkFile(file) {
  const text = readFileSync(file, 'utf8')
  checkLanguage(file, text)
  const n = codeLines(text)
  if (n > HARD_LINES) report('error', file, `${n} lines, over the hard limit of ${HARD_LINES}`)
  else if (n > SOFT_LINES) report('warn', file, `${n} lines, over the recommended ${SOFT_LINES}; consider splitting`)
  if (BANNED_NAMES.test(basename(file))) report('error', file, 'banned file name: name the file after what it is')
  if (basename(file) === 'index.ts') checkBarrel(file, text)
}

function checkBarrel(file, text) {
  const body = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//') && !l.startsWith('*') && !l.startsWith('/*'))
  const isReexport = (l) => /^export (type )?(\*|\{)/.test(l) || /^[\w\s,{}]*\} from /.test(l) || /^[\w,\s]+,?$/.test(l)
  if (!body.every(isReexport)) report('error', file, 'index.ts may only re-export; it must not contain logic')
}

function walk(dir) {
  const entries = readdirSync(dir)
  const sources = entries.filter((e) => isSource(e) && statSync(join(dir, e)).isFile())
  if (posix(dir).includes('/src') && sources.length > MAX_FILES_PER_DIR) {
    report('error', dir, `${sources.length} source files, over the limit of ${MAX_FILES_PER_DIR}; split into subdirectories`)
  }
  for (const e of entries) {
    if (shouldSkip(e)) continue
    const p = join(dir, e)
    if (statSync(p).isDirectory()) walk(p)
    else if (posix(p).includes('/src/') && isSource(e)) checkFile(p)
    else if (posix(p).includes('/src/') && isTest(e)) checkLanguage(p, readFileSync(p, 'utf8'))
  }
}

for (const root of ROOTS) walk(root)

for (const f of findings) console.log(`${f.level === 'error' ? '✗' : '⚠'} ${f.file}: ${f.message}`)
const errors = findings.filter((f) => f.level === 'error').length
console.log(errors ? `\nstructure check failed: ${errors} error(s)` : `structure check passed (${findings.length} warning(s))`)
process.exit(errors ? 1 : 0)
