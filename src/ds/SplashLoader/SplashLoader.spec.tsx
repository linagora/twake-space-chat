/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { SplashLoader } from './SplashLoader'

jest.mock('lottie-web/build/player/lottie_light', () => ({
  __esModule: true,
  default: { loadAnimation: jest.fn(() => ({ destroy: jest.fn() })) }
}))

describe('SplashLoader', () => {
  it('names the page for a screen reader and hides the animation', () => {
    const query = {
      matches: false,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    }
    window.matchMedia = jest.fn().mockReturnValue(query)
    renderWithTheme(<SplashLoader label="Connecting" data-testid="starting" />)

    expect(screen.getByRole('status', { name: 'Connecting' })).toBeTruthy()
    expect(
      screen.getByTestId('splash-animation').getAttribute('aria-hidden')
    ).toBe('true')
  })
})
