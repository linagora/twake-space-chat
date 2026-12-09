import { readBrowserKind } from './browserKind'

/*
 * The steps that unblock notifications differ by browser: which family the
 * user agent says (real strings, December 2026 and before).
 */
const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
const OPERA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0'
const BRAVE_LIKE_ARC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const CHROMIUM_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chromium/131.0.0.0 Chrome/131.0.0.0 Safari/537.36'
const FIREFOX =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0'
const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

describe('readBrowserKind', () => {
  it.each([
    ['Chrome', CHROME],
    ['Edge', EDGE],
    ['Opera', OPERA],
    ['Arc, Dia and Brave, which say Chrome', BRAVE_LIKE_ARC],
    ['Chromium', CHROMIUM_LINUX]
  ])('reads %s as chromium', (_name, userAgent) => {
    expect(readBrowserKind(userAgent)).toBe('chromium')
  })

  it('reads Firefox', () => {
    expect(readBrowserKind(FIREFOX)).toBe('firefox')
  })

  it('reads Safari only when no Chrome token is there', () => {
    expect(readBrowserKind(SAFARI)).toBe('safari')
    expect(readBrowserKind(SAFARI_IPHONE)).toBe('safari')
  })

  it('reads anything else, or nothing, as other', () => {
    expect(readBrowserKind('curl/8.4.0')).toBe('other')
    expect(readBrowserKind('')).toBe('other')
  })
})
