/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { type EventLine, type RoomLine } from '@/domain/roomLine'
import type * as Mocks from '@/test/chatPaneMocks'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomLineItem } from './RoomLineItem'

jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

const event = (
  id: string,
  kind: EventLine['kind'],
  name: string
): EventLine => ({
  id,
  at: 1,
  kind,
  actorId: '@a:x',
  actorName: name
})

const show = (line: RoomLine): void => {
  renderWithTheme(<RoomLineItem line={line} />)
}

describe('RoomLineItem', () => {
  it('says whose security keys are new, as a status', () => {
    show({ id: 'i', at: 1, kind: 'identity', name: 'Bob' })
    const line = screen.getByRole('status')
    expect(line).toBe(screen.getByTestId('identity-line'))
    expect(line.textContent).toBe('profile.identityLine {"name":"Bob"}')
  })

  it('shows one change as its own line of text', () => {
    show(event('e', 'renamed', 'Alice'))
    expect(screen.getByText(/roomLine\.renamed/).textContent).toContain('Alice')
    expect(screen.queryByTestId('room-line-toggle')).toBeNull()
  })

  it('folds a run into a count, closed at first', () => {
    show({
      id: 'g',
      at: 1,
      kind: 'group',
      lines: [event('1', 'left', 'Ann'), event('2', 'left', 'Bea')]
    })
    expect(screen.getByText(/roomLine\.changes/).textContent).toContain(
      '{"count":2}'
    )
    expect(
      screen.getByTestId('room-line-toggle').getAttribute('aria-expanded')
    ).toBe('false')
    expect(screen.queryByText(/Ann/)).toBeNull()
  })

  it('lists each change when opened and hides them again when closed', () => {
    show({
      id: 'g',
      at: 1,
      kind: 'group',
      lines: [event('1', 'left', 'Ann'), event('2', 'left', 'Bea')]
    })
    const toggle = screen.getByTestId('room-line-toggle')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(/Ann/)).toBeTruthy()
    expect(screen.getByText(/Bea/)).toBeTruthy()
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText(/Ann/)).toBeNull()
  })
})
