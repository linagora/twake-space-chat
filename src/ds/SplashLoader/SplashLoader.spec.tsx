/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { SplashLoader } from './SplashLoader'

jest.mock('lottie-web/build/player/lottie_light', () => ({
  __esModule: true,
  default: { loadAnimation: () => ({ destroy: () => undefined }) }
}))

beforeEach(() => {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: false,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn()
  })
})
afterEach(() => {
  jest.restoreAllMocks()
})

describe('SplashLoader', () => {
  it('names the page for a screen reader alone, and hides the animation', () => {
    renderWithTheme(<SplashLoader label="Connecting" data-testid="starting" />)

    const status = screen.getByRole('status', { name: 'Connecting' })
    expect(getComputedStyle(status).width).toBe('1px')
    expect(
      screen.getByTestId('splash-animation').getAttribute('aria-hidden')
    ).toBe('true')
  })

  it.each([
    ['600ms', 400],
    ['0ms', 2500]
  ])(
    'waits %s to show the words it is asked to show, on a page opened %i ms ago',
    (wait, openedFor) => {
      jest.spyOn(performance, 'now').mockReturnValue(openedFor)
      renderWithTheme(<SplashLoader label="Loading" isLabelShown />)

      const status = screen.getByRole('status', { name: 'Loading' })
      expect(getComputedStyle(status).width).not.toBe('1px')
      expect(getComputedStyle(status).animation).toContain(` 0s ${wait} `)
    }
  )
})
