/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { PersonAvatar } from './PersonAvatar'

const mockMedia = jest.fn((_mxc: string | null) => 'blob:pic')
const mockPresence = jest.fn((_userId: string) => ({
  isOnline: true,
  isAway: false
}))
jest.mock('./useMediaUrl', () => ({
  useMediaUrl: (mxc: string | null) => mockMedia(mxc)
}))
jest.mock('./useStatus', () => ({
  usePresence: (userId: string) => mockPresence(userId)
}))

describe('PersonAvatar', () => {
  beforeEach(() => {
    mockMedia.mockClear()
    mockPresence.mockClear()
  })

  it('draws a ghost for a person who is gone, with no picture and no presence dot', () => {
    const { container } = renderWithTheme(
      <PersonAvatar
        name="Ann Lee"
        mxcUrl="mxc://x/pic"
        size={40}
        presenceOf="@ann:x"
        isGone
      />
    )

    expect(screen.getByTestId('ghost-avatar')).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.queryByText('AL')).toBeNull()
    expect(mockPresence).not.toHaveBeenCalled()
    expect(screen.queryByTestId('presence-dot')).toBeNull()
  })

  it('keeps the picture and the presence of a person who is here', () => {
    renderWithTheme(
      <PersonAvatar
        name="Ann Lee"
        mxcUrl="mxc://x/pic"
        size={40}
        presenceOf="@ann:x"
      />
    )

    expect(screen.queryByTestId('ghost-avatar')).toBeNull()
    expect(mockPresence).toHaveBeenCalledWith('@ann:x')
  })
})
