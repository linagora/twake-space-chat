/** @jest-environment jsdom */
// The pinned pill of the room header is as tall as the group of actions
// beside it (design feedback room, Bob, 2026-12-15: « make them same
// height »; 36 px against 40 px measured on production). The pill is a
// button: it is measured as the user sees it, its height on the page.
import { screen } from '@testing-library/react'

import { ActionPill } from '@/ds/PaneHeader/ActionPill'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PinnedPill } from './PinnedPill'

function renderHeaderLine(): void {
  renderWithTheme(
    <>
      <PinnedPill label="Pinned message" text="the agenda" counter="1/5" />
      <ActionPill>
        <button type="button">Search</button>
      </ActionPill>
    </>
  )
}

const heightOf = (element: HTMLElement): string =>
  getComputedStyle(element).height

describe('the pinned pill of the room header', () => {
  it('is as tall as the group of actions beside it', () => {
    renderHeaderLine()

    expect(
      heightOf(screen.getByRole('button', { name: 'Pinned message' }))
    ).toBe(heightOf(screen.getByTestId('header-actions')))
  })

  it('is 40 px tall, the height of the group of actions on production', () => {
    renderHeaderLine()

    expect(
      heightOf(screen.getByRole('button', { name: 'Pinned message' }))
    ).toBe('40px')
    expect(heightOf(screen.getByTestId('header-actions'))).toBe('40px')
  })

  it('is as tall without a counter', () => {
    renderWithTheme(<PinnedPill label="Pinned message" text="the agenda" />)

    expect(
      heightOf(screen.getByRole('button', { name: 'Pinned message' }))
    ).toBe('40px')
  })
})
