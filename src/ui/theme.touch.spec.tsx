/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { CssBaseline, Button } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'
import { PHONE, valueOf } from '@/test/touchScreen'

beforeEach(() => {
  renderWithTheme(
    <>
      <CssBaseline />
      <button type="button">Plain</button>
      <a href="https://example.test">Link</a>
      <div role="button" tabIndex={0}>
        Custom
      </div>
      <Button>Themed</Button>
    </>
  )
})

const controls: Record<string, () => HTMLElement> = {
  'a button': () => screen.getByRole('button', { name: 'Plain' }),
  'a link': () => screen.getByRole('link', { name: 'Link' }),
  'an element with role=button': () =>
    screen.getByRole('button', { name: 'Custom' }),
  'a MUI button': () => screen.getByRole('button', { name: 'Themed' })
}

describe.each(Object.entries(controls))(
  '%s on a touch screen',
  (_name, find) => {
    it('shows no grey flash when tapped', () => {
      const control = find()

      expect(
        valueOf(control, '-webkit-tap-highlight-color', { screen: PHONE })
      ).toMatch(/^(transparent|rgba\(0,\s*0,\s*0,\s*0\))$/)
    })

    it('does not wait for a double tap', () => {
      const control = find()

      expect(valueOf(control, 'touch-action', { screen: PHONE })).toBe(
        'manipulation'
      )
    })
  }
)
