/**
 * A URL that points at this device: `localhost`, `127.0.0.1` or `::1`. Anything else is not a
 * local gateway, even when it answers. A missing scheme is treated as `http://`.
 */
export function parseLocalUrl(value: string): URL | null {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `http://${value}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  const host = url.hostname.toLowerCase()
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1'
  return isLocal ? url : null
}

/** The port a URL talks to, with the protocol default filled in. */
export function portOf(url: URL): string {
  if (url.port !== '') return url.port
  return url.protocol === 'https:' ? '443' : '80'
}
