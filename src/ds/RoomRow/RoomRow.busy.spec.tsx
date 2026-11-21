/** @jest-environment jsdom */
// Writing to a person can take seconds right after the app loads: the row
// pressed says it is being opened, stays in place with its name, and a press
// meanwhile starts nothing. Only that row waits, the others stay usable
// (D365).
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { RoomRow, type RoomRowProps } from './RoomRow'

const rowOf = (props: Partial<RoomRowProps> = {}): ReactElement => (
  <ul>
    <RoomRow
      name="Zoe Martin"
      detail="@zoe:example.org"
      unreadCount={0}
      hasMention={false}
      isSelected={false}
      onOpen={() => undefined}
      unreadLabel="3 unread messages"
      {...props}
    />
  </ul>
)

const zoe = (): HTMLElement =>
  screen.getByRole('button', { name: /Zoe Martin/ })

afterEach(cleanup)

describe('a room row being opened', () => {
  it('says it is busy while it is being opened', () => {
    renderWithTheme(rowOf({ isBusy: true }))
    expect(zoe().getAttribute('aria-busy')).toBe('true')
  })

  it('does not say it is busy otherwise', () => {
    renderWithTheme(rowOf())
    expect(zoe().getAttribute('aria-busy')).not.toBe('true')
  })

  it('does not say it is busy once the opening ended', () => {
    const { rerender } = renderWithTheme(rowOf({ isBusy: true }))
    rerender(themed(rowOf({ isBusy: false })))
    expect(zoe().getAttribute('aria-busy')).not.toBe('true')
  })

  it('a press while busy opens nothing', () => {
    const onOpen = jest.fn()
    renderWithTheme(rowOf({ isBusy: true, onOpen }))
    fireEvent.click(zoe())
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('keyboard only: Enter while busy opens nothing', () => {
    const onOpen = jest.fn()
    renderWithTheme(rowOf({ isBusy: true, onOpen }))
    act(() => {
      zoe().focus()
    })
    fireEvent.keyDown(zoe(), { key: 'Enter' })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('keyboard only: Enter on a row not busy opens it', () => {
    const onOpen = jest.fn()
    renderWithTheme(rowOf({ onOpen }))
    act(() => {
      zoe().focus()
    })
    fireEvent.keyDown(zoe(), { key: 'Enter' })
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('a Ctrl press while busy selects nothing either', () => {
    const onOpen = jest.fn()
    const onSelect = jest.fn()
    renderWithTheme(rowOf({ isBusy: true, onOpen, onSelect }))
    fireEvent.click(zoe(), { ctrlKey: true })
    expect(onSelect).not.toHaveBeenCalled()
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('a press once the opening ended opens it again', () => {
    const onOpen = jest.fn()
    const { rerender } = renderWithTheme(rowOf({ isBusy: true, onOpen }))
    rerender(themed(rowOf({ isBusy: false, onOpen })))
    fireEvent.click(zoe())
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('a row not busy opens on a press', () => {
    const onOpen = jest.fn()
    renderWithTheme(rowOf({ onOpen }))
    fireEvent.click(zoe())
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('keeps its name and its Matrix id while busy', () => {
    renderWithTheme(rowOf({ isBusy: true }))
    expect(zoe().textContent).toContain('Zoe Martin')
    expect(zoe().textContent).toContain('@zoe:example.org')
  })

  it('stays the same row, its content untouched, when it becomes busy', () => {
    const { rerender } = renderWithTheme(rowOf())
    const before = zoe()
    const content = before.innerHTML

    rerender(themed(rowOf({ isBusy: true })))

    // Dimmed in place: no spinner, nothing added or taken away
    expect(zoe()).toBe(before)
    expect(zoe().innerHTML).toBe(content)
  })

  describe('as an option of the quick switcher', () => {
    const option = (): HTMLElement =>
      screen.getByRole('option', { name: /Zoe Martin/ })

    it('says it is busy and a press opens nothing', () => {
      const onOpen = jest.fn()
      renderWithTheme(rowOf({ isBusy: true, onOpen, optionId: 'zoe' }))
      expect(option().getAttribute('aria-busy')).toBe('true')
      fireEvent.click(option())
      expect(onOpen).not.toHaveBeenCalled()
    })
  })
})
