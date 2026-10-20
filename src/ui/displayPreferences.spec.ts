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
})
