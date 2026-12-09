/** The family of a browser, as far as the steps to unblock notifications go. */
export type BrowserKind = 'chromium' | 'firefox' | 'safari' | 'other'

/**
 * Reads the family from the user agent. Chrome, Edge, Opera, Arc, Dia and
 * Brave all say « Chrome » (and Safari too), so Safari is tested last.
 */
export function readBrowserKind(userAgent: string): BrowserKind {
  if (userAgent.includes('Firefox/')) return 'firefox'
  if (/Chrom(e|ium)\/|Edg\/|OPR\/|CriOS\//.test(userAgent)) return 'chromium'
  return userAgent.includes('Safari/') ? 'safari' : 'other'
}
