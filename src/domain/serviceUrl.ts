const LOOPBACK = ['localhost', '127.0.0.1']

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
