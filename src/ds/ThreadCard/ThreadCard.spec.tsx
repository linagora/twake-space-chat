/** @jest-environment jsdom */
// The card of a thread is hovered tens of times a day in the timeline: its
// colour changes quickly, on a curve of the app, not on the 300 ms ease-in-out
// of MUI (Emil skills audit, D633).
import { fireEvent, screen } from '@testing-library/react'

import { transitionsOf } from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { EASE_OUT } from '../motion'
import { ThreadCard } from './ThreadCard'

describe('ThreadCard', () => {
  it('changes colour on hover in 200 ms at most, on a curve of the app', () => {
    renderWithTheme(
      <ThreadCard
        countLabel="3 messages"
        lastAuthor="Marie"
        lastText="See you"
        lastWhen="2 min ago"
        isUnread={false}
        onClick={() => undefined}
      />
    )

    const hover = transitionsOf(
      screen.getByRole('button', { name: /3 messages/ })
    ).find(({ property }) => property === 'background-color')
    expect(hover).toBeDefined()
    expect(hover?.ms).toBeLessThanOrEqual(200)
    // A colour eases (CSS `ease`), or follows the curve of the app
    expect(['ease', EASE_OUT]).toContain(hover?.easing)
  })
})

describe('ThreadCard, opened from anywhere on it', () => {
  it.each([['3 messages ›'], ['Marie'], [': See you']])(
    'opens the thread on a press on « %s »',
    text => {
      const onClick = jest.fn()
      renderWithTheme(
        <ThreadCard
          countLabel="3 messages"
          lastAuthor="Marie"
          lastText="See you"
          lastWhen="2 min ago"
          isUnread={false}
          onClick={onClick}
        />
      )

      fireEvent.click(screen.getByText(text))

      expect(onClick).toHaveBeenCalledTimes(1)
    }
  )
})
