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
