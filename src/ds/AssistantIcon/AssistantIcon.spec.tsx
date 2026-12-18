/** @jest-environment jsdom */
import { act, screen, waitFor } from '@testing-library/react'

import { renderWithTheme, themed } from '@/test/renderWithTheme'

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

function enter(target: Element, pointerType: string): void {
  move(target, 'pointerenter', pointerType)
}

function leave(target: Element, pointerType = 'mouse'): void {
  move(target, 'pointerleave', pointerType)
}

function move(target: Element, type: string, pointerType: string): void {
  const event = new Event(type)
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  act(() => {
    target.dispatchEvent(event)
  })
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

  it('does not play when it appears', async () => {
    renderWithTheme(<AssistantIcon />)

    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })
    expect(loadAnimation).toHaveBeenCalledWith(
      expect.objectContaining({
        renderer: 'svg',
        loop: false,
        autoplay: false,
        path: '/lottie/anim-scribe.json',
        container: screen.getByTestId('assistant-icon')
      })
    )
    expect(animation.goToAndPlay).not.toHaveBeenCalled()
  })

  it('rests on its first frame once drawn, until the mouse comes', async () => {
    renderWithTheme(<AssistantIcon />)
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })
    const onLoaded = animation.addEventListener.mock.calls.find(
      ([name]) => name === 'DOMLoaded'
    )?.[1]
    act(() => onLoaded?.())

    expect(animation.goToAndPlay).not.toHaveBeenCalled()
  })

  it('does not play when a finger or a pen enters its button', async () => {
    renderWithTheme(
      <button type="button">
        <AssistantIcon />
      </button>
    )
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })

    enter(screen.getByRole('button'), 'touch')
    enter(screen.getByRole('button'), 'pen')

    expect(animation.goToAndPlay).not.toHaveBeenCalled()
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

  it('never plays under reduced motion, even for the mouse', async () => {
    mockReducedMotion(true)
    renderWithTheme(
      <button type="button">
        <AssistantIcon />
      </button>
    )
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })

    enter(screen.getByRole('button'), 'mouse')

    expect(animation.goToAndPlay).not.toHaveBeenCalled()
  })

  it('plays from the start when the mouse enters its button', async () => {
    renderWithTheme(
      <button type="button">
        <AssistantIcon />
      </button>
    )
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })

    enter(screen.getByRole('button'), 'mouse')

    expect(animation.goToAndPlay).toHaveBeenCalledWith(0, true)
  })

  it('goes back to its still first frame at once when the mouse leaves its button', async () => {
    renderWithTheme(
      <button type="button">
        <AssistantIcon />
      </button>
    )
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })
    enter(screen.getByRole('button'), 'mouse')
    expect(animation.goToAndStop).not.toHaveBeenCalled()

    leave(screen.getByRole('button'))

    expect(animation.goToAndStop).toHaveBeenCalledWith(0, true)
  })

  it('does nothing more when the mouse leaves after the icon has gone', async () => {
    const { unmount } = renderWithTheme(
      <button type="button">
        <AssistantIcon />
      </button>
    )
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })
    const button = screen.getByRole('button')
    enter(button, 'mouse')
    const detached = button.cloneNode(false) as Element
    unmount()
    animation.goToAndStop.mockClear()

    leave(button)
    leave(detached)

    expect(animation.goToAndStop).not.toHaveBeenCalled()
  })

  it('plays when the mouse enters a menu item holding it', async () => {
    renderWithTheme(
      <div role="menuitem">
        <AssistantIcon />
      </div>
    )
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })

    enter(screen.getByRole('menuitem'), 'mouse')

    expect(animation.goToAndPlay).toHaveBeenCalledWith(0, true)
  })

  it('plays when the mouse enters its own box outside any control', async () => {
    renderWithTheme(<AssistantIcon />)
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })

    enter(screen.getByTestId('assistant-icon'), 'mouse')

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

describe('AssistantIcon isStill', () => {
  const loaded = async (): Promise<void> => {
    await waitFor(() => {
      expect(loadAnimation).toHaveBeenCalledTimes(1)
    })
  }

  it('stays on its first frame when it is still from the start, and a mouse does not play it', async () => {
    renderWithTheme(
      <button type="button">
        <AssistantIcon isStill />
      </button>
    )
    await loaded()

    enter(screen.getByRole('button'), 'mouse')

    expect(animation.goToAndPlay).not.toHaveBeenCalled()
  })

  it('goes back to its first frame when it becomes still', async () => {
    const { rerender } = renderWithTheme(<AssistantIcon />)
    await loaded()
    animation.goToAndStop.mockClear()

    rerender(themed(<AssistantIcon isStill />))

    expect(animation.goToAndStop).toHaveBeenCalledWith(0, true)
  })

  it('plays on the mouse again once it is no longer still', async () => {
    const { rerender } = renderWithTheme(
      <button type="button">
        <AssistantIcon isStill />
      </button>
    )
    await loaded()
    rerender(
      themed(
        <button type="button">
          <AssistantIcon isStill={false} />
        </button>
      )
    )

    enter(screen.getByRole('button'), 'mouse')

    expect(animation.goToAndPlay).toHaveBeenCalledWith(0, true)
  })
})
