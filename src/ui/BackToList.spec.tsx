/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { BackToList, ListFoldButton } from './BackToList'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({ useNavigate: () => mockNavigate }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

function setNarrow(isNarrow: boolean): void {
  window.matchMedia = jest.fn().mockReturnValue({
    matches: isNarrow,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('BackToList', () => {
  it('goes back to the list of conversations on a phone', () => {
    setNarrow(true)
    renderWithTheme(<BackToList />)

    fireEvent.click(screen.getByRole('button', { name: 'regions.back' }))

    expect(mockNavigate).toHaveBeenCalledWith('/')
  })

  it('goes back to another list, under its name, on a phone', () => {
    setNarrow(true)
    renderWithTheme(<BackToList to="/settings" label="Settings" />)

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))

    expect(mockNavigate).toHaveBeenCalledWith('/settings')
  })

  it('shows nothing on a large screen', () => {
    setNarrow(false)
    renderWithTheme(<BackToList to="/settings" />)

    expect(screen.queryByTestId('back-to-list')).toBe(null)
  })

  it('goes where it is told on a large screen, its list on a phone', () => {
    setNarrow(false)
    const { unmount } = renderWithTheme(<BackToList wideTo="/rooms/!r" />)
    fireEvent.click(screen.getByTestId('back-to-list'))
    expect(mockNavigate).toHaveBeenLastCalledWith('/rooms/!r')
    unmount()

    setNarrow(true)
    renderWithTheme(<BackToList wideTo="/rooms/!r" />)
    fireEvent.click(screen.getByTestId('back-to-list'))
    expect(mockNavigate).toHaveBeenLastCalledWith('/')
  })
})

describe('ListFoldButton', () => {
  it('puts the list away, and says so', () => {
    setNarrow(false)
    const onToggle = jest.fn()
    renderWithTheme(<ListFoldButton isFolded={false} onToggle={onToggle} />)

    const button = screen.getByRole('button', { name: 'regions.hideList' })
    expect(button.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(button)

    expect(onToggle).toHaveBeenCalled()
  })

  it('brings the list back', () => {
    setNarrow(false)
    renderWithTheme(<ListFoldButton isFolded onToggle={() => undefined} />)

    const button = screen.getByRole('button', { name: 'regions.showList' })
    expect(button.getAttribute('aria-expanded')).toBe('false')
  })

  it('does not exist on a phone', () => {
    setNarrow(true)
    renderWithTheme(<ListFoldButton isFolded onToggle={() => undefined} />)

    expect(screen.queryByTestId('fold-list')).toBe(null)
  })
})
