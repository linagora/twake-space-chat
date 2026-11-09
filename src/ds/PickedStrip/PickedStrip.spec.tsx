/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { withAncestors } from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { EASE_OUT } from '../motion'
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
    // The cross is placed in absolute against the first positioned box
    // above it: that box must be its person, not a box in the flow under
    // the name, cut by the strip
    const positioned = (el: HTMLElement): boolean =>
      /relative|absolute|fixed|sticky/.test(getComputedStyle(el).position)
    let box: HTMLElement | null = screen.getByTestId('s-remove')
    while (box && getComputedStyle(box).position !== 'absolute')
      box = box.parentElement
    expect(box).not.toBeNull()
    let up = box?.parentElement ?? null
    while (up && !positioned(up)) up = up.parentElement
    expect(up).toBe(person)
  })

  // What unfolds takes the 200 ms and the curve of D34, as the spaces of the
  // room list (Emil skills audit, Dxxx), not the 300 ms of MUI
  it('opens at the first pick in 200 ms, on the curve of the app', () => {
    const view = renderWithTheme(
      <PickedStrip testId="s" items={[]} onRemove={jest.fn()} />
    )
    view.rerender(
      themed(
        <PickedStrip testId="s" items={[item('a')]} onRemove={jest.fn()} />
      )
    )

    const unfolding = withAncestors(screen.getByTestId('s')).find(
      element =>
        element instanceof HTMLElement && element.style.transitionDuration
    ) as HTMLElement | undefined
    expect(unfolding?.style.transitionDuration).toBe('200ms')
    expect(unfolding?.style.transitionTimingFunction).toBe(EASE_OUT)
  })
})
