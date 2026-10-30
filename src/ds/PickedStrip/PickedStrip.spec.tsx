/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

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
  <TwakeMuiThemeProvider>{ui}</TwakeMuiThemeProvider>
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

  it('places each cross on the corner of its person, not under the name (#935)', () => {
    renderWithTheme(
      <PickedStrip testId="s" items={[item('a')]} onRemove={jest.fn()} />
    )
    const person = screen.getByTestId('s-person')
    // The box placed in absolute must have the person as its first
    // positioned ancestor: a positioned box between them takes the place
    // and the cross falls under the name, cut by the strip
    let box: HTMLElement | null = screen.getByTestId('s-remove')
    while (box && getComputedStyle(box).position !== 'absolute')
      box = box.parentElement
    expect(box).not.toBeNull()
    let up = box?.parentElement ?? null
    while (up && up !== person) {
      expect(getComputedStyle(up).position).toBe('static')
      up = up.parentElement
    }
    expect(up).toBe(person)
  })
})
