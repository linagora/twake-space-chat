/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { AssistantIcon } from './AssistantIcon'

type Handler = () => void
const animation = {
  destroy: jest.fn(),
  goToAndPlay: jest.fn(),
  goToAndStop: jest.fn(),
  addEventListener: jest.fn<undefined, [string, Handler]>()
}
const loadAnimation = jest.fn<typeof animation, [Record<string, unknown>]>()

jest.mock('lottie-web/build/player/lottie_light', () => ({
  __esModule: true,
  default: {
    loadAnimation: (options: Record<string, unknown>) => loadAnimation(options)
  }
}))

function mockReducedMotion(reduce: boolean): void {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn()
  }))
}

beforeEach(() => {
  jest.clearAllMocks()
  loadAnimation.mockReturnValue(animation)
  mockReducedMotion(false)
})

describe('AssistantIcon', () => {
  it('is a decorative box of the requested size', () => {
    renderWithTheme(<AssistantIcon size={32} />)
    const box = screen.getByTestId('assistant-icon')

    expect(box.getAttribute('aria-hidden')).toBe('true')
    expect(getComputedStyle(box).width).toBe('32px')
    expect(getComputedStyle(box).height).toBe('32px')
  })

  it('is 24 px by default', () => {
    renderWithTheme(<AssistantIcon />)
    const box = screen.getByTestId('assistant-icon')

    expect(getComputedStyle(box).width).toBe('24px')
    expect(getComputedStyle(box).height).toBe('24px')
  })

  it('shows the static assistant icon until the player is loaded', () => {
    renderWithTheme(<AssistantIcon />)

    expect(
      screen.getByTestId('assistant-icon').querySelector('svg')
    ).not.toBeNull()
    expect(loadAnimation).not.toHaveBeenCalled()
  })

  it('leaves only the drawing in its box once the player has drawn', async () => {
    renderWithTheme(<AssistantIcon />)
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })
    const onLoaded = animation.addEventListener.mock.calls.find(
      ([name]) => name === 'DOMLoaded'
    )?.[1]
    act(() => onLoaded?.())

    expect(screen.getByTestId('assistant-icon').querySelector('svg')).toBeNull()
  })

  it('plays the scribe animation once when it appears', async () => {
    renderWithTheme(<AssistantIcon />)

    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })
    expect(loadAnimation).toHaveBeenCalledWith(
      expect.objectContaining({
        renderer: 'svg',
        loop: false,
        autoplay: true,
        path: '/lottie/anim-scribe.json',
        container: screen.getByTestId('assistant-icon')
      })
    )
  })

  it('does not autoplay and rests on its first frame under reduced motion', async () => {
    mockReducedMotion(true)
    renderWithTheme(<AssistantIcon />)

    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })
    expect(loadAnimation).toHaveBeenCalledWith(
      expect.objectContaining({ autoplay: false, loop: false })
    )
    const onLoaded = animation.addEventListener.mock.calls.find(
      ([name]) => name === 'DOMLoaded'
    )?.[1]
    expect(onLoaded).toBeDefined()
    act(() => onLoaded?.())

    expect(animation.goToAndStop).toHaveBeenCalledWith(0, true)
  })

  it('never plays on hover under reduced motion', async () => {
    mockReducedMotion(true)
    renderWithTheme(
      <button type="button">
        <AssistantIcon />
      </button>
    )
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })

    fireEvent.pointerEnter(screen.getByRole('button'))

    expect(animation.goToAndPlay).not.toHaveBeenCalled()
  })

  it('plays again from the start when the pointer enters its button', async () => {
    renderWithTheme(
      <button type="button">
        <AssistantIcon />
      </button>
    )
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })

    fireEvent.pointerEnter(screen.getByRole('button'))

    expect(animation.goToAndPlay).toHaveBeenCalledWith(0, true)
  })

  it('plays again when the pointer enters a menu item holding it', async () => {
    renderWithTheme(
      <div role="menuitem">
        <AssistantIcon />
      </div>
    )
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })

    fireEvent.pointerEnter(screen.getByRole('menuitem'))

    expect(animation.goToAndPlay).toHaveBeenCalledWith(0, true)
  })

  it('plays again when the pointer enters its own box outside any control', async () => {
    renderWithTheme(<AssistantIcon />)
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })

    fireEvent.pointerEnter(screen.getByTestId('assistant-icon'))

    expect(animation.goToAndPlay).toHaveBeenCalledWith(0, true)
  })

  it('stops its animation when it disappears', async () => {
    const { unmount } = renderWithTheme(<AssistantIcon />)
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })

    unmount()

    expect(animation.destroy).toHaveBeenCalledTimes(1)
  })

  it('starts nothing when it disappears before the player is loaded', async () => {
    const { unmount } = renderWithTheme(<AssistantIcon />)
    unmount()
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(loadAnimation).not.toHaveBeenCalled()
  })
})
