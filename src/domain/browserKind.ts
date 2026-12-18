export type BrowserKind = 'chromium' | 'firefox' | 'safari' | 'other'

export function readBrowserKind(userAgent: string): BrowserKind {
  if (userAgent.includes('Firefox/')) return 'firefox'
  if (/Chrom(e|ium)\/|Edg\/|OPR\/|CriOS\//.test(userAgent)) return 'chromium'
  return userAgent.includes('Safari/') ? 'safari' : 'other'
}
