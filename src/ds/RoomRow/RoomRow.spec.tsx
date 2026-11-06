/** @jest-environment jsdom */
import { cleanup, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomRow } from './RoomRow'

const NAME = 'Weekly sync'
const SENDER = 'René CORDIER'

/** The size the text is drawn at: the first one set up its ancestors, in px. */
function fontPx(element: Element | null): number {
  for (let at = element; at; at = at.parentElement) {
    const size = getComputedStyle(at).fontSize
    if (size.endsWith('rem')) return parseFloat(size) * 16
    if (size.endsWith('px')) return parseFloat(size)
  }
  return Number.NaN
}

/** The size of the name and of the last message line, in one view. */
function sizes(isDense: boolean): { name: number; preview: number } {
  renderWithTheme(
    <RoomRow
      name={NAME}
      isDense={isDense}
      sender={SENDER}
      preview="is there a recording of the meeting?"
      unreadCount={0}
      hasMention={false}
      isSelected={false}
      onOpen={() => undefined}
      unreadLabel="No unread messages"
    />
  )
  const result = {
    name: fontPx(screen.getByText(NAME)),
    preview: fontPx(screen.getByText(new RegExp(SENDER)))
  }
  cleanup()
  return result
}

describe('RoomRow', () => {
  it('draws the last message smaller than the name in the compact view, so the name stands out', () => {
    const compact = sizes(true)
    expect(compact.preview).toBeLessThan(compact.name)
  })

  it('draws the last message 2 px smaller in the compact view than in the comfortable one, the name unchanged', () => {
    const comfortable = sizes(false)
    const compact = sizes(true)
    expect(comfortable.preview - compact.preview).toBe(2)
    expect(compact.name).toBe(comfortable.name)
  })
})
