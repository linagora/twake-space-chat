/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { UnreadThreadBanner } from './UnreadThreadBanner'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

describe('the banner of an unread thread', () => {
  it('opens the thread that keeps the room unread', () => {
    const onOpen = jest.fn()
    renderWithTheme(<UnreadThreadBanner threadId="$root" onOpen={onOpen} />)

    fireEvent.click(screen.getByTestId('unread-thread-open'))

    expect(onOpen).toHaveBeenCalledWith('$root')
  })
})
