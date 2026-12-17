/** @jest-environment jsdom */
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

function sizeOf(element: Element | null): string {
  for (let at = element; at; at = at.parentElement) {
    const size = getComputedStyle(at).fontSize
    if (size) return size
  }
  return ''
}

const inPx = (size: string): number =>
  size.endsWith('rem') ? parseFloat(size) * 16 : parseFloat(size)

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
