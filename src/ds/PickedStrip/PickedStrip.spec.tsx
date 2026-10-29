/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { ACCESSIBLE_THEME } from '@/app/theme'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PickedStrip, type PickedItem } from './PickedStrip'

const item = (id: string): PickedItem => ({
  id,
  label: id,
  fullName: id,
  avatar: null,
  removeLabel: `Remove ${id}`
})

const themed = (ui: ReactElement): ReactElement => (
  <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
    {ui}
  </TwakeMuiThemeProvider>
)

describe('PickedStrip', () => {
  it('names each cross, and scrolls to the end on a new pick only', () => {
    const onRemove = jest.fn()
    const view = renderWithTheme(
      <PickedStrip
        testId="s"
        items={[item('a'), item('b'), item('c')]}
        onRemove={onRemove}
      />
    )
    const strip = screen.getByTestId('s')
    Object.defineProperty(strip, 'scrollWidth', { value: 500 })
    strip.scrollLeft = 10
    view.rerender(
      themed(
        <PickedStrip
          testId="s"
          items={[item('a'), item('c')]}
          onRemove={onRemove}
        />
      )
    )
    expect(strip.scrollLeft).toBe(10)
    view.rerender(
      themed(
        <PickedStrip
          testId="s"
          items={[item('a'), item('c'), item('d')]}
          onRemove={onRemove}
        />
      )
    )
    expect(strip.scrollLeft).toBe(500)
    fireEvent.click(screen.getByRole('button', { name: 'Remove c' }))
    expect(onRemove).toHaveBeenCalledWith('c', expect.anything())
  })
})
