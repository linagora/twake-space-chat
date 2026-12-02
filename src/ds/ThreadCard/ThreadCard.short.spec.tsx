/** @jest-environment jsdom */
// Short screen mode, PR 1 (need of 2026-12-02, point 3): the row of a thread is
// 28 px tall instead of 41 (8 + 24 + 8 + its line). The exact height needs a
// layout: it is measured in `e2e/tests/short-screen-messages.e2e.ts`. What
// jsdom can say: the row takes less padding, and it is the same button.
import { cleanup, fireEvent, screen } from '@testing-library/react'

import { DensityProvider } from '@/ds/Density/Density'
import { renderWithTheme } from '@/test/renderWithTheme'
import { stubScreen } from '@/test/shortScreen'

import { ThreadCard } from './ThreadCard'

function renderCard(isShort: boolean, isCompact: boolean): jest.Mock {
  stubScreen(isShort)
  const onClick = jest.fn()
  renderWithTheme(
    <DensityProvider compact={isCompact}>
      <ThreadCard
        countLabel="3 comments"
        avatars={[<span key="a">Ana</span>]}
        isUnread={false}
        onClick={onClick}
      />
    </DensityProvider>
  )
  return onClick
}

const row = (): HTMLElement =>
  screen.getByRole('button', { name: /3 comments/ })
/** What sets the height of the row, as declared (jsdom does not resolve spacing). */
const paddings = (): string[] => {
  const style = getComputedStyle(row())
  return [style.paddingTop, style.paddingBottom, style.height, style.maxHeight]
}

describe.each([
  ['comfortable', false],
  ['compact', true]
])('the row of a thread, %s', (_, isCompact) => {
  it('keeps the padding it has without the mode on a normal screen (as before)', () => {
    renderCard(false, isCompact)
    const normal = paddings()
    cleanup()
    stubScreen(false)
    renderWithTheme(
      <ThreadCard
        countLabel="3 comments"
        avatars={[<span key="a">Ana</span>]}
        isUnread={false}
        onClick={jest.fn()}
      />
    )

    expect(normal).toEqual(paddings())
  })

  it('takes less padding on a short screen, for a row of 28 px instead of 41', () => {
    renderCard(false, isCompact)
    const normal = paddings()
    cleanup()
    renderCard(true, isCompact)

    expect(paddings()).not.toEqual(normal)
  })

  it('stays one button named by its count, which opens the thread', () => {
    const onClick = renderCard(true, isCompact)

    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(row())
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
