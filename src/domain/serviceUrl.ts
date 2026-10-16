const LOOPBACK = ['localhost', '127.0.0.1']

/**
 * Whether a URL may receive a token (D209): `https:`, or `http:` on the
 * loopback only (dev and the e2e stack). A `{template}` counts as a label.
 */
export function isServiceUrl(value: string): boolean {
  try {
    const { protocol, hostname } = new URL(value.replace(/\{[^}]*\}/g, 'x'))
    return (
      protocol === 'https:' ||
      (protocol === 'http:' && LOOPBACK.includes(hostname))
    )
  } catch {
    return false
  }
}
