import { deviceDisplayName } from './deviceName'

const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
const EDGE_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0'
const FIREFOX_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0'
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'

describe('deviceDisplayName', () => {
  it('names the browser and the system', () => {
    expect(deviceDisplayName(CHROME_MAC)).toBe('Twake Chat (Chrome on macOS)')
    expect(deviceDisplayName(EDGE_WINDOWS)).toBe('Twake Chat (Edge on Windows)')
    expect(deviceDisplayName(FIREFOX_LINUX)).toBe(
      'Twake Chat (Firefox on Linux)'
    )
    expect(deviceDisplayName(SAFARI_IPHONE)).toBe('Twake Chat (Safari on iOS)')
    expect(deviceDisplayName(CHROME_ANDROID)).toBe(
      'Twake Chat (Chrome on Android)'
    )
  })

  it('falls back to the name of the pusher when nothing is known', () => {
    expect(deviceDisplayName('')).toBe('Twake Chat (web)')
    expect(deviceDisplayName('SomeBot/1.0')).toBe('Twake Chat (web)')
  })
})
