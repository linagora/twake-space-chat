/** @jest-environment jsdom */
describe('readDisplayPreferences', () => {
  beforeEach(() => {
    jest.resetModules()
  })

  it('falls back to the Figma gradient for a wallpaper that no longer exists', async () => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ wallpaper: 'forest' })
    )
    const { readDisplayPreferences } = await import('./displayPreferences')

    expect(readDisplayPreferences().wallpaper).toBe('default')
  })

  it('keeps the plain paper', async () => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ wallpaper: 'none' })
    )
    const { readDisplayPreferences } = await import('./displayPreferences')

    expect(readDisplayPreferences().wallpaper).toBe('none')
  })

  it('leaves high contrast to the system (null) until the user chooses', async () => {
    const { readDisplayPreferences } = await import('./displayPreferences')

    expect(readDisplayPreferences().highContrast).toBeNull()
  })

  it('keeps a stored no, and ignores anything else', async () => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ highContrast: false })
    )
    let prefs = await import('./displayPreferences')
    expect(prefs.readDisplayPreferences().highContrast).toBe(false)

    jest.resetModules()
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ highContrast: 'yes' })
    )
    prefs = await import('./displayPreferences')
    expect(prefs.readDisplayPreferences().highContrast).toBeNull()
  })
})

// The eye of the Markdown preview of the composer (D803) is hidden unless the
// user turns « Markdown preview » on (Clément, 2026-11-25): a choice of this
// device, off by default, anything but a stored yes reads as off.
describe('readDisplayPreferences, the Markdown preview', () => {
  beforeEach(() => {
    jest.resetModules()
    localStorage.clear()
  })

  it('is off on a device that never chose', async () => {
    const { readDisplayPreferences } = await import('./displayPreferences')

    expect(readDisplayPreferences().markdownPreview).toBe(false)
  })

  it('is off when the other choices are stored but not this one', async () => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ textSize: 'large', grayscale: true })
    )
    const { readDisplayPreferences } = await import('./displayPreferences')

    expect(readDisplayPreferences().markdownPreview).toBe(false)
  })

  it('keeps a stored yes', async () => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ markdownPreview: true })
    )
    const { readDisplayPreferences } = await import('./displayPreferences')

    expect(readDisplayPreferences().markdownPreview).toBe(true)
  })

  it.each([['yes'], [1], ['true'], [null], [{}]])(
    'reads %p as off',
    async stored => {
      localStorage.setItem(
        'twake-chat.display',
        JSON.stringify({ markdownPreview: stored })
      )
      const { readDisplayPreferences } = await import('./displayPreferences')

      expect(readDisplayPreferences().markdownPreview).toBe(false)
    }
  )

  it('is off when the storage holds no JSON', async () => {
    localStorage.setItem('twake-chat.display', '{not json')
    const { readDisplayPreferences } = await import('./displayPreferences')

    expect(readDisplayPreferences().markdownPreview).toBe(false)
  })

  it('is kept on the device once turned on, and read back after a reload', async () => {
    let prefs = await import('./displayPreferences')
    prefs.saveDisplayPreferences({ markdownPreview: true })

    jest.resetModules()
    prefs = await import('./displayPreferences')
    expect(prefs.readDisplayPreferences().markdownPreview).toBe(true)
  })
})

// « Pop calls out into a window » (Clément, 2026-11-25): a choice of this
// device, off by default; anything but a stored yes reads as off.
describe('readDisplayPreferences, the pop out of calls', () => {
  const popOutCalls = (prefs: object): unknown =>
    (prefs as Record<string, unknown>).popOutCalls

  beforeEach(() => {
    jest.resetModules()
    localStorage.clear()
  })

  it('is off on a device that never chose', async () => {
    const { readDisplayPreferences } = await import('./displayPreferences')

    expect(popOutCalls(readDisplayPreferences())).toBe(false)
  })

  it('keeps a stored yes', async () => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ popOutCalls: true })
    )
    const { readDisplayPreferences } = await import('./displayPreferences')

    expect(popOutCalls(readDisplayPreferences())).toBe(true)
  })

  it.each([['yes'], [1], ['true'], [null]])('reads %p as off', async stored => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ popOutCalls: stored })
    )
    const { readDisplayPreferences } = await import('./displayPreferences')

    expect(popOutCalls(readDisplayPreferences())).toBe(false)
  })

  it('is kept on the device once turned on, and read back after a reload', async () => {
    let prefs = await import('./displayPreferences')
    prefs.saveDisplayPreferences({ ...({ popOutCalls: true } as object) })

    jest.resetModules()
    prefs = await import('./displayPreferences')
    expect(popOutCalls(prefs.readDisplayPreferences())).toBe(true)
  })
})
