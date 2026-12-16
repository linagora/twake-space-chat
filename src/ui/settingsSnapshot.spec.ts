import { type DisplayPreferences } from './displayPreferences'
import {
  browserOf,
  buildSettingsSnapshot,
  isoWeekOf,
  osOf
} from './settingsSnapshot'

/*
 * Need of 2026-11-25 (Clément): the options chosen in Settings ›
 * Personalization before the analytics existed are unknown; product wants
 * « at time T, X browsers have option A ». Once a week each browser tells
 * what it has chosen, anonymously (D805): coarse browser and OS, never the
 * user agent, nothing that names the person.
 */

describe('the week of a snapshot', () => {
  it('names the ISO week of the year, in UTC', () => {
    expect(isoWeekOf(new Date('2026-11-25T12:00:00Z'))).toBe('2026-W48')
  })

  it('starts a new week on Monday', () => {
    expect(isoWeekOf(new Date('2026-11-30T00:00:00Z'))).toBe('2026-W49')
  })

  it('counts a Sunday evening in America by the Monday of UTC', () => {
    expect(isoWeekOf(new Date('2026-11-29T23:30:00-05:00'))).toBe('2026-W49')
  })

  it('keeps the first days of January in the last week of the year before', () => {
    expect(isoWeekOf(new Date('2027-01-01T12:00:00Z'))).toBe('2026-W53')
  })

  it('puts the last days of December in the first week of the year after', () => {
    expect(isoWeekOf(new Date('2024-12-30T12:00:00Z'))).toBe('2025-W01')
  })

  it('writes the week on two digits', () => {
    expect(isoWeekOf(new Date('2026-01-05T12:00:00Z'))).toBe('2026-W02')
  })

  it('puts a 1 January that falls on a Thursday in week 1 of its year', () => {
    expect(isoWeekOf(new Date('2026-01-01T12:00:00Z'))).toBe('2026-W01')
  })
})

const UA = {
  chromeMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edgeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  operaWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0',
  firefoxLinux:
    'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  chromeIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  firefoxIpad:
    'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  chromebook:
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
}

describe('the browser of a snapshot', () => {
  it.each([
    ['Chrome', UA.chromeMac, 'chrome'],
    ['Edge, which also says Chrome', UA.edgeWindows, 'edge'],
    ['Firefox', UA.firefoxLinux, 'firefox'],
    ['Safari', UA.safariMac, 'safari'],
    ['Safari of an iPhone', UA.safariIphone, 'safari'],
    ['Chrome of an iPhone (CriOS)', UA.chromeIphone, 'chrome'],
    ['Firefox of an iPad (FxiOS)', UA.firefoxIpad, 'firefox'],
    ['Chrome of Android', UA.chromeAndroid, 'chrome'],
    ['Opera, which also says Chrome', UA.operaWindows, 'other'],
    ['no user agent', '', 'other']
  ])('names %s', (_, ua, browser) => {
    expect(browserOf(ua)).toBe(browser)
  })
})

describe('the system of a snapshot', () => {
  it.each([
    ['macOS', UA.chromeMac, 'mac'],
    ['Windows', UA.edgeWindows, 'windows'],
    ['Linux', UA.firefoxLinux, 'linux'],
    ['an iPhone, which also says Mac OS X', UA.safariIphone, 'ios'],
    ['an iPad', UA.firefoxIpad, 'ios'],
    ['Android, which also says Linux', UA.chromeAndroid, 'android'],
    ['ChromeOS', UA.chromebook, 'other'],
    ['no user agent', '', 'other']
  ])('names %s', (_, ua, os) => {
    expect(osOf(ua)).toBe(os)
  })
})

const DISPLAY: DisplayPreferences = {
  clock: '24h',
  density: 'compact',
  roomOrder: 'sections',
  textSize: 'large',
  bubbleAlign: 'left',
  language: 'fr',
  statusPreset: 'away',
  wallpaper: 'none',
  seenStyle: 'avatars',
  grayscale: true,
  highContrast: true,
  markdownPreview: true,
  popOutCalls: true
}

const input = (
  overrides: Partial<Parameters<typeof buildSettingsSnapshot>[0]> = {}
): Parameters<typeof buildSettingsSnapshot>[0] => ({
  display: DISPLAY,
  themeMode: 'dark',
  isAutoplay: false,
  composerStyle: 'compact',
  composerArm: 'new',
  autoTranslate: 'translate-french',
  userAgent: UA.edgeWindows,
  isInstalled: true,
  isEmbedded: false,
  accountCount: 2,
  viewportWidth: 1024,
  screenWidth: 1440,
  ...overrides
})

describe('the settings snapshot', () => {
  it('tells every option of Personalization, with the browser and the system', () => {
    expect(buildSettingsSnapshot(input())).toEqual({
      name: 'settings_snapshot',
      themeMode: 'dark',
      language: 'fr',
      density: 'compact',
      roomOrder: 'sections',
      wallpaper: 'none',
      seenStyle: 'avatars',
      markdownPreview: true,
      textSize: 'large',
      highContrast: 'on',
      grayscale: true,
      bubbleAlign: 'left',
      clock: '24h',
      popOutCalls: true,
      isAutoplay: false,
      composerStyle: 'compact',
      composerArm: 'new',
      autoTranslate: 'translate-french',
      browser: 'edge',
      os: 'windows',
      isInstalled: true,
      isEmbedded: false,
      accountCount: 2,
      viewport: '769-1279',
      screen: '1280-1679'
    })
  })

  it('tells the composer arm of the account, apart from the style chosen', () => {
    const snapshot = buildSettingsSnapshot(
      input({ composerStyle: 'new', composerArm: 'compact' })
    )

    expect(snapshot.composerStyle).toBe('new')
    expect(snapshot.composerArm).toBe('compact')
  })

  it.each([
    [768, 'under-769'],
    [1279, '769-1279'],
    [1280, '1280-1679'],
    [1680, '1680-up']
  ])(
    'tells a window of %i px as the coarse bucket %s',
    (viewportWidth, bucket) => {
      expect(buildSettingsSnapshot(input({ viewportWidth })).viewport).toBe(
        bucket
      )
    }
  )

  it('never tells the pixels of the window or of the screen', () => {
    const snapshot = buildSettingsSnapshot(
      input({ viewportWidth: 1003, screenWidth: 2011 })
    )

    expect(JSON.stringify(snapshot)).not.toMatch(/1003|2011/)
  })

  it('tells the screen apart from the window', () => {
    const snapshot = buildSettingsSnapshot(
      input({ viewportWidth: 700, screenWidth: 1920 })
    )

    expect(snapshot.viewport).toBe('under-769')
    expect(snapshot.screen).toBe('1680-up')
  })

  it('says the high contrast follows the system when none was chosen', () => {
    const snapshot = buildSettingsSnapshot(
      input({ display: { ...DISPLAY, highContrast: null } })
    )

    expect(snapshot.highContrast).toBe('system')
  })

  it('says the high contrast is off when turned off', () => {
    const snapshot = buildSettingsSnapshot(
      input({ display: { ...DISPLAY, highContrast: false } })
    )

    expect(snapshot.highContrast).toBe('off')
  })

  it('says the automatic translation is off when none was chosen', () => {
    expect(
      buildSettingsSnapshot(input({ autoTranslate: null })).autoTranslate
    ).toBe('off')
  })

  it('never sends the user agent, which tells too much of the browser', () => {
    const snapshot = buildSettingsSnapshot(input())

    expect(JSON.stringify(snapshot).includes('Mozilla')).toBe(false)
    expect(Object.keys(snapshot)).not.toContain('userAgent')
  })

  it('never sends the status, a choice of the person rather than of the screen', () => {
    const snapshot = buildSettingsSnapshot(input())

    expect(Object.keys(snapshot)).not.toContain('statusPreset')
    expect(JSON.stringify(snapshot).includes('away')).toBe(false)
  })

  it('says calls are not popped out when the option is off', () => {
    const snapshot = buildSettingsSnapshot(
      input({ display: { ...DISPLAY, popOutCalls: false } })
    )

    expect(snapshot).toHaveProperty('popOutCalls', false)
  })

  it.each([
    [0, 1],
    [1, 1],
    [5, 5],
    [7, 5]
  ])('counts %i accounts as %i, the app holding 1 to 5', (given, sent) => {
    expect(
      buildSettingsSnapshot(input({ accountCount: given })).accountCount
    ).toBe(sent)
  })
})

/*
 * Check of 2026-11-26 (Clément): « Pop calls out into a window » (D821) was
 * added to Personalization while the snapshot (D824) was written, and the
 * snapshot never told it. Every option of DisplayPreferences is told by the
 * snapshot, under the property named here, or left out for the reason
 * written beside it. `Record<keyof DisplayPreferences, …>`: a new option
 * fails the typecheck until it is named here; DISPLAY, typed the same way,
 * gives it a value.
 */
const TOLD_AS: Record<keyof DisplayPreferences, string | null> = {
  clock: 'clock',
  density: 'density',
  roomOrder: 'roomOrder',
  textSize: 'textSize',
  bubbleAlign: 'bubbleAlign',
  language: 'language',
  wallpaper: 'wallpaper',
  seenStyle: 'seenStyle',
  grayscale: 'grayscale',
  // Told under the same name, as `on` / `off` / `system`
  highContrast: 'highContrast',
  markdownPreview: 'markdownPreview',
  popOutCalls: 'popOutCalls',
  // Never told: the status is a choice of the person, not of the screen (D805)
  statusPreset: null
}

describe('the settings snapshot, every option of Personalization', () => {
  it('names every option, told or left out with its reason', () => {
    expect(Object.keys(DISPLAY).filter(key => !(key in TOLD_AS))).toEqual([])
  })

  it.each(
    Object.entries(TOLD_AS).flatMap(([option, property]) =>
      property === null ? [] : [[option, property]]
    )
  )('tells the option %s as %s', (_, property) => {
    expect(buildSettingsSnapshot(input())).toHaveProperty(property)
  })
})
