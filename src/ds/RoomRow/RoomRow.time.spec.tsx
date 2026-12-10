/** @jest-environment jsdom */
// Clément, 2026-11-25: in the room list, the time of the last message is
// drawn at the size of the line under the name: 13 px, 11 px in the compact
// list (D589, D599), and it follows the text size of the settings as that
// line does (D261).
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomRow } from './RoomRow'

const renderRow = (isDense: boolean): void => {
  renderWithTheme(
    <ul>
      <RoomRow
        name="Weekly sync"
        isDense={isDense}
        sender="René Cordier"
        preview="is there a recording of the meeting?"
        time="10:34"
        unreadCount={0}
        hasMention={false}
        isSelected={false}
        onOpen={() => undefined}
        unreadLabel="No unread messages"
      />
    </ul>
  )
}

/** The size the text is drawn at: the first one set up its ancestors, as
 * written (a `rem` follows the text size of the settings). */
function sizeOf(element: Element | null): string {
  for (let at = element; at; at = at.parentElement) {
    const size = getComputedStyle(at).fontSize
    if (size) return size
  }
  return ''
}

const inPx = (size: string): number =>
  size.endsWith('rem') ? parseFloat(size) * 16 : parseFloat(size)

/** The time, and the line under the name (who wrote, then the message). */
const sizes = (): { time: string; line: string } => ({
  time: sizeOf(screen.getByTestId('room-time')),
  line: sizeOf(screen.getByText(/René Cordier/).closest('div'))
})

describe('RoomRow, the time of the last message', () => {
  it('is drawn at 13 px, the size of the line under the name', () => {
    renderRow(false)

    const { time, line } = sizes()
    expect(inPx(time)).toBe(13)
    expect(time).toBe(line)
  })

  it('is drawn at 11 px in the compact list, as the line under the name', () => {
    renderRow(true)

    const { time, line } = sizes()
    expect(inPx(time)).toBe(11)
    expect(time).toBe(line)
  })

  it('follows the text size of the settings: a size in rem, not in px', () => {
    renderRow(false)

    expect(sizes().time).toMatch(/rem$/)
  })
})
