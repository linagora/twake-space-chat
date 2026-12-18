/** @jest-environment jsdom */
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
