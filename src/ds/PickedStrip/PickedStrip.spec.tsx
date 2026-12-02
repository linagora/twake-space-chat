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

  it('shows each person as one pill, avatar and first name, that is the remove button', () => {
    const onRemove = jest.fn()
    renderWithTheme(
      <PickedStrip
        testId="s"
        items={[
          {
            ...item('ann'),
            label: 'Ann',
            avatar: <img alt="" src="ann.png" data-testid="ann-avatar" />
          }
        ]}
        onRemove={onRemove}
      />
    )
    const people = screen.getAllByRole('listitem')
    expect(people).toHaveLength(1)
    const [person] = people
    expect(person).toBe(screen.getByTestId('s-person'))
    // One button per person, inside its list item: the whole pill
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(1)
    const pill = screen.getByRole('button', { name: 'Remove ann' })
    expect(pill).toBe(screen.getByTestId('s-remove'))
    expect(person?.contains(pill)).toBe(true)
    expect(pill.textContent).toContain('Ann')
    expect(pill.contains(screen.getByTestId('ann-avatar'))).toBe(true)
    // A click on the name or the avatar removes, not only on the cross
    fireEvent.click(screen.getByText('Ann'))
    fireEvent.click(screen.getByTestId('ann-avatar'))
    expect(onRemove).toHaveBeenCalledTimes(2)
    expect(onRemove).toHaveBeenCalledWith('ann', expect.anything())
  })

  it('keeps the pills in one line that scrolls sideways, never wraps', () => {
    renderWithTheme(
      <PickedStrip
        testId="s"
        items={[item('a'), item('b'), item('c')]}
        onRemove={jest.fn()}
      />
    )
    const list = screen.getByRole('list')
    expect(list).toBe(screen.getByTestId('s'))
    const style = getComputedStyle(list)
    expect(style.display).toBe('flex')
    expect(style.flexWrap).not.toBe('wrap')
    expect(['auto', 'scroll']).toContain(style.overflowX)
    for (const person of screen.getAllByTestId('s-person'))
      expect(getComputedStyle(person).flexShrink).toBe('0')
  })

  it('gives the whole name on hover, as the first name is short', async () => {
    renderWithTheme(
      <PickedStrip
        testId="s"
        items={[{ ...item('ann'), label: 'Ann', fullName: 'Ann Lee-Martin' }]}
        onRemove={jest.fn()}
      />
    )
    fireEvent.mouseOver(screen.getByTestId('s-remove'))
    expect(await screen.findByText('Ann Lee-Martin')).toBeTruthy()
  })

  it('is a target of at least 24 px', () => {
    renderWithTheme(
      <PickedStrip testId="s" items={[item('a')]} onRemove={jest.fn()} />
    )
    const style = getComputedStyle(screen.getByTestId('s-remove'))
    const height = Math.max(
      parseFloat(style.height) || 0,
      parseFloat(style.minHeight) || 0
    )
    expect(height).toBeGreaterThanOrEqual(24)
  })

  // What unfolds takes the 200 ms and the curve of D34, as the spaces of the
  // room list (Emil skills audit, D633), not the 300 ms of MUI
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
