/** Normalize an absolute POSIX path: drop `.` segments, resolve `..` and collapse slashes. */
export function normalizePosixPath(path: string): string {
  if (!path.startsWith('/')) {
    throw new Error(`memory file system paths must be absolute, got "${path}"`)
  }
  const segments: string[] = []
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') continue
    else if (segment === '..') segments.pop()
    else segments.push(segment)
  }
  return `/${segments.join('/')}`
}

/** Parent directory of a normalized absolute path; the root is its own parent. */
export function dirnameOf(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash <= 0 ? '/' : path.slice(0, slash)
}

/** True when `path` is `parent` itself or lies below it. */
export function isInside(path: string, parent: string): boolean {
  return parent === '/' || path === parent || path.startsWith(`${parent}/`)
}
