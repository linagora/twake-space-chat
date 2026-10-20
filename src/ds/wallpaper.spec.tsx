/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { Box } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { wallpaper } from './wallpaper'

function backgroundOf(scheme: 'light' | 'dark'): string {
  renderWithTheme(
    <Box data-testid="wallpaper" sx={theme => wallpaper(theme)} />
  )
  // The provider writes the scheme of its theme on the root as it mounts
  document.documentElement.dataset.theme = scheme
  return getComputedStyle(screen.getByTestId('wallpaper')).backgroundColor
}

describe('wallpaper', () => {
  afterEach(() => {
    delete document.documentElement.dataset.embedded
    delete document.documentElement.dataset.theme
    delete document.documentElement.dataset.wallpaper
  })

  it('is the paper of Twake Chat on its own', () => {
    expect(backgroundOf('light')).toBe('rgb(222, 228, 252)')
  })

  it('is the paper of the theme inside Twake Space', () => {
    document.documentElement.dataset.embedded = ''

    expect(backgroundOf('light')).toBe('var(--twake-palette-background-paper)')
  })

  it('is the gradient the user picked', () => {
    document.documentElement.dataset.wallpaper = 'ocean'

    expect(backgroundOf('light')).toBe('rgb(223, 243, 251)')
  })

  it('is the dark gradient the user picked, in the dark scheme', () => {
    document.documentElement.dataset.wallpaper = 'ocean'

    expect(backgroundOf('dark')).toBe('rgb(27, 44, 60)')
  })

  it('is the paper of the theme when the user picked none', () => {
    document.documentElement.dataset.wallpaper = 'none'

    expect(backgroundOf('light')).toBe('var(--twake-palette-background-paper)')
  })
})
