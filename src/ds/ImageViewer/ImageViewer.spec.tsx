/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { declared } from '@/test/cssRules'
import { renderWithTheme, themed } from '@/test/renderWithTheme'
import {
  DESKTOP,
  PHONE,
  asTouchScreen,
  keepsClearOf,
  restoreScreen,
  rulesFor,
  valueOf
} from '@/test/touchScreen'

import { ImageViewer, type ImageViewerProps } from './ImageViewer'

const base = {
  src: 'blob:one',
  alt: 'one',
  title: 'one.png',
  downloadLabel: 'Download',
  closeLabel: 'Close',
  loadingLabel: 'Loading…',
  onDownload: jest.fn(),
  onClose: jest.fn()
}

function steps(
  onPrevious: jest.Mock | null,
  onNext: jest.Mock | null
): NonNullable<ImageViewerProps['steps']> {
  return {
    previousLabel: 'Previous image',
    nextLabel: 'Next image',
    positionLabel: '2 of 3',
    onPrevious,
    onNext
  }
}

function video(
  overrides: Partial<NonNullable<ImageViewerProps['video']>> = {}
): NonNullable<ImageViewerProps['video']> {
  return {
    unplayableLabel: null,
    poster: null,
    compactLabel: 'Compact',
    onError: jest.fn(),
    onCompact: jest.fn(),
    ...overrides
  }
}

function loader(): HTMLElement | null {
  return screen.queryByRole('progressbar', { name: 'Loading…' })
}

/** The dialog renders in a portal: the still is looked up in the document. */
function stillOf(poster: string): Element | null {
  return document.querySelector(`img[src="${poster}"]`)
}

describe('ImageViewer', () => {
  it('omits the download button when no download handler is provided', () => {
    renderWithTheme(
      <ImageViewer {...base} variant="avatar" onDownload={undefined} />
    )
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })

  it('has no arrows for a single image', () => {
    renderWithTheme(<ImageViewer {...base} />)
    expect(screen.queryByLabelText('Next image')).toBeNull()
  })

  it('steps with the arrows and the keys, and disables an end', () => {
    const onPrevious = jest.fn()
    renderWithTheme(<ImageViewer {...base} steps={steps(onPrevious, null)} />)
    expect(screen.getByText('2 of 3')).toBeTruthy()
    expect(screen.getByLabelText('Next image')).toHaveProperty(
      'ariaDisabled',
      'true'
    )
    fireEvent.click(screen.getByLabelText('Previous image'))
    expect(onPrevious).toHaveBeenLastCalledWith('pointer')
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    expect(onPrevious).toHaveBeenLastCalledWith('keyboard')
  })

  it('goes forward on the right key', () => {
    const onNext = jest.fn()
    renderWithTheme(<ImageViewer {...base} steps={steps(null, onNext)} />)
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(onNext).toHaveBeenCalledWith('keyboard')
  })

  it('says an image still downloading loads', () => {
    renderWithTheme(<ImageViewer {...base} src={undefined} />)
    expect(loader()).not.toBeNull()
  })

  it('says a PDF still downloading loads', () => {
    renderWithTheme(<ImageViewer {...base} src={undefined} isDocument />)
    expect(loader()).not.toBeNull()
  })

  it('shows no loader once the image is there', () => {
    renderWithTheme(<ImageViewer {...base} />)
    expect(loader()).toBeNull()
  })

  it('shows the still of a video still downloading, under the loader', () => {
    renderWithTheme(
      <ImageViewer
        {...base}
        src={undefined}
        video={video({ poster: 'blob:still' })}
      />
    )
    expect(stillOf('blob:still')).not.toBeNull()
    expect(loader()).not.toBeNull()
  })

  it('gives the video its still before its first frame', () => {
    renderWithTheme(
      <ImageViewer {...base} video={video({ poster: 'blob:still' })} />
    )
    expect(screen.getByLabelText('one').getAttribute('poster')).toBe(
      'blob:still'
    )
  })

  it('says a video loads until its first frame is there', () => {
    renderWithTheme(<ImageViewer {...base} video={video()} />)
    expect(loader()).not.toBeNull()
    fireEvent.loadedData(screen.getByLabelText('one'))
    expect(loader()).toBeNull()
  })

  it('says why a video cannot play, without a loader', () => {
    renderWithTheme(
      <ImageViewer
        {...base}
        src={null}
        video={video({ unplayableLabel: 'This video cannot play here' })}
      />
    )
    expect(screen.getByText('This video cannot play here')).toBeTruthy()
    expect(loader()).toBeNull()
  })

  it('shows no endless loader for an image that failed to download', () => {
    renderWithTheme(<ImageViewer {...base} src={null} />)
    expect(loader()).toBeNull()
  })

  it('shows no endless loader for a PDF that failed to download', () => {
    renderWithTheme(<ImageViewer {...base} src={null} isDocument />)
    expect(loader()).toBeNull()
  })

  it('shows a downloaded PDF in its frame, without a loader', () => {
    renderWithTheme(<ImageViewer {...base} src="blob:doc" isDocument />)
    expect(screen.getByTestId('pdf-viewer-frame')).toBeTruthy()
    expect(loader()).toBeNull()
  })

  it('says the next video loads after stepping past a played one', () => {
    const { rerender } = renderWithTheme(
      <ImageViewer {...base} video={video()} />
    )
    fireEvent.loadedData(screen.getByLabelText('one'))
    expect(loader()).toBeNull()
    rerender(
      themed(<ImageViewer {...base} src="blob:two" alt="two" video={video()} />)
    )
    expect(screen.getByLabelText('two')).toBeTruthy()
    expect(loader()).not.toBeNull()
  })
  describe('an image the browser cannot draw (#1164)', () => {
    const NOTICE = "This image couldn't be displayed here. Download it to view"

    it('says so instead of a broken picture, and keeps the Download button', () => {
      renderWithTheme(<ImageViewer {...base} failedLabel={NOTICE} />)

      fireEvent.error(screen.getByRole('img', { name: 'one' }))

      expect(screen.getByText(NOTICE)).toBeTruthy()
      expect(screen.queryByRole('img', { name: 'one' })).toBeNull()
      expect(document.querySelector('img[src]')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Download' }))
      expect(base.onDownload).toHaveBeenCalled()
    })

    it('shows no notice while the image displays', () => {
      renderWithTheme(<ImageViewer {...base} failedLabel={NOTICE} />)

      expect(screen.queryByText(NOTICE)).toBeNull()
      expect(screen.getByRole('img', { name: 'one' })).toBeTruthy()
    })
  })

  describe('a click on the blank area around the media', () => {
    it('closes the viewer of an image', () => {
      const onClose = jest.fn()
      renderWithTheme(<ImageViewer {...base} onClose={onClose} />)
      fireEvent.click(screen.getByTestId('image-viewer-backdrop'))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('closes the viewer of a video', () => {
      const onClose = jest.fn()
      renderWithTheme(
        <ImageViewer {...base} onClose={onClose} video={video()} />
      )
      fireEvent.click(screen.getByTestId('image-viewer-backdrop'))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('closes the viewer of a PDF', () => {
      const onClose = jest.fn()
      renderWithTheme(
        <ImageViewer {...base} src="blob:doc" isDocument onClose={onClose} />
      )
      fireEvent.click(screen.getByTestId('image-viewer-backdrop'))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('does not close it when the image is clicked', () => {
      const onClose = jest.fn()
      renderWithTheme(<ImageViewer {...base} onClose={onClose} />)
      fireEvent.click(screen.getByRole('img', { name: 'one' }))
      expect(onClose).not.toHaveBeenCalled()
    })

    it('does not close it when the video is clicked', () => {
      const onClose = jest.fn()
      renderWithTheme(
        <ImageViewer {...base} onClose={onClose} video={video()} />
      )
      fireEvent.click(screen.getByLabelText('one'))
      expect(onClose).not.toHaveBeenCalled()
    })

    it('does not close it when the PDF frame is clicked', () => {
      const onClose = jest.fn()
      renderWithTheme(
        <ImageViewer {...base} src="blob:doc" isDocument onClose={onClose} />
      )
      fireEvent.click(screen.getByTestId('pdf-viewer-frame'))
      expect(onClose).not.toHaveBeenCalled()
    })

    it('does not close it when a step or the download button is clicked', () => {
      const onClose = jest.fn()
      const onDownload = jest.fn()
      renderWithTheme(
        <ImageViewer
          {...base}
          onClose={onClose}
          onDownload={onDownload}
          steps={steps(jest.fn(), jest.fn())}
        />
      )
      fireEvent.click(screen.getByLabelText('Previous image'))
      fireEvent.click(screen.getByLabelText('Next image'))
      fireEvent.click(screen.getByLabelText('Download'))
      expect(onDownload).toHaveBeenCalledTimes(1)
      expect(onClose).not.toHaveBeenCalled()
    })
  })
})

// Need of 2026-12-03 (Emil audit, touch, mobile-native and gestures): on a
// phone the two arrows took 96 px of a 390 px screen from the picture, and
// there was no way to step but to aim at them. On a touch screen the arrows
// no longer take width from the picture, and a horizontal swipe on the picture
// goes to the next or the previous one. The arrows and the keys keep working.
// (jsdom lays nothing out: the width itself is for a phone, e2e/tests/
// image-viewer-swipe.e2e.ts.)
describe('ImageViewer on a touch screen', () => {
  afterEach(restoreScreen)

  /** A pointer event of `pointerType` (jsdom has no PointerEvent). */
  function pointer(
    target: Element,
    type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
    { x, y = 300, id = 1, kind = 'touch' }: PointerAt
  ): void {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y
    })
    Object.defineProperty(event, 'pointerType', { value: kind })
    Object.defineProperty(event, 'pointerId', { value: id })
    Object.defineProperty(event, 'isPrimary', { value: id === 1 })
    fireEvent(target, event)
  }
  interface PointerAt {
    x: number
    y?: number
    id?: number
    kind?: string
  }

  /** A finger from `from` to `to` on `target`, then lifted. */
  function swipe(
    target: Element,
    from: { x: number; y?: number },
    to: { x: number; y?: number }
  ): void {
    pointer(target, 'pointerdown', from)
    pointer(target, 'pointermove', {
      x: (from.x + to.x) / 2,
      y: ((from.y ?? 300) + (to.y ?? 300)) / 2
    })
    pointer(target, 'pointermove', to)
    pointer(target, 'pointerup', to)
  }

  const picture = (): HTMLElement => screen.getByRole('img', { name: 'one' })

  function renderSteps(): { onPrevious: jest.Mock; onNext: jest.Mock } {
    asTouchScreen()
    const handlers = { onPrevious: jest.fn(), onNext: jest.fn() }
    renderWithTheme(
      <ImageViewer
        {...base}
        steps={steps(handlers.onPrevious, handlers.onNext)}
      />
    )
    return handlers
  }

  /** The errors a gesture throws: React reports one of a handler on `window`. */
  function errorsOf(gesture: () => void): unknown[] {
    const errors: unknown[] = []
    const onError = (event: ErrorEvent): void => {
      event.preventDefault()
      errors.push(event.error)
    }
    window.addEventListener('error', onError)
    try {
      gesture()
    } finally {
      window.removeEventListener('error', onError)
    }
    return errors
  }

  it('does nothing, and throws nothing, on the dimmed arrow at an end', () => {
    asTouchScreen()
    const onNext = jest.fn()
    renderWithTheme(<ImageViewer {...base} steps={steps(null, onNext)} />)

    const errors = errorsOf(() => {
      fireEvent.click(screen.getByLabelText('Previous image'))
    })

    expect(errors).toEqual([])
    expect(onNext).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Previous image')).toBeTruthy()
  })

  it('does nothing, and throws nothing, on the dimmed next arrow at the last picture', () => {
    asTouchScreen()
    const onPrevious = jest.fn()
    renderWithTheme(<ImageViewer {...base} steps={steps(onPrevious, null)} />)

    const errors = errorsOf(() => {
      fireEvent.click(screen.getByLabelText('Next image'))
    })

    expect(errors).toEqual([])
    expect(onPrevious).not.toHaveBeenCalled()
  })

  it('does nothing, and throws nothing, on a swipe over a picture alone', () => {
    asTouchScreen()
    renderWithTheme(<ImageViewer {...base} />)

    const errors = errorsOf(() => {
      swipe(picture(), { x: 300 }, { x: 200 })
      swipe(picture(), { x: 100 }, { x: 200 })
    })

    expect(errors).toEqual([])
    expect(picture()).toBeTruthy()
  })

  it('does nothing, and throws nothing, on a swipe past an end', () => {
    asTouchScreen()
    const onPrevious = jest.fn()
    renderWithTheme(<ImageViewer {...base} steps={steps(onPrevious, null)} />)

    // To the left: the next one, which the last picture has not
    const errors = errorsOf(() => {
      swipe(picture(), { x: 300 }, { x: 200 })
    })

    expect(errors).toEqual([])
    expect(onPrevious).not.toHaveBeenCalled()
  })

  it('goes to the next one on a swipe to the left', () => {
    const { onNext, onPrevious } = renderSteps()

    swipe(picture(), { x: 300 }, { x: 200 })

    expect(onNext).toHaveBeenCalledTimes(1)
    expect(onNext).toHaveBeenCalledWith('pointer')
    expect(onPrevious).not.toHaveBeenCalled()
  })

  it('goes to the previous one on a swipe to the right', () => {
    const { onNext, onPrevious } = renderSteps()

    swipe(picture(), { x: 100 }, { x: 200 })

    expect(onPrevious).toHaveBeenCalledTimes(1)
    expect(onPrevious).toHaveBeenCalledWith('pointer')
    expect(onNext).not.toHaveBeenCalled()
  })

  it('does nothing for a short move of the finger (a tap, a tremor)', () => {
    const { onNext, onPrevious } = renderSteps()

    swipe(picture(), { x: 300 }, { x: 270 })
    swipe(picture(), { x: 100 }, { x: 130 })

    expect(onNext).not.toHaveBeenCalled()
    expect(onPrevious).not.toHaveBeenCalled()
  })

  it('does nothing for a vertical move, even a long one that drifts sideways', () => {
    const { onNext, onPrevious } = renderSteps()

    swipe(picture(), { x: 300, y: 100 }, { x: 240, y: 400 })
    swipe(picture(), { x: 100, y: 400 }, { x: 160, y: 100 })

    expect(onNext).not.toHaveBeenCalled()
    expect(onPrevious).not.toHaveBeenCalled()
  })

  it('does nothing for a pinch: two fingers that move apart or together', () => {
    const { onNext, onPrevious } = renderSteps()
    const image = picture()

    pointer(image, 'pointerdown', { x: 180, id: 1 })
    pointer(image, 'pointerdown', { x: 220, id: 2 })
    pointer(image, 'pointermove', { x: 80, id: 1 })
    pointer(image, 'pointermove', { x: 320, id: 2 })
    pointer(image, 'pointerup', { x: 80, id: 1 })
    pointer(image, 'pointerup', { x: 320, id: 2 })

    expect(onNext).not.toHaveBeenCalled()
    expect(onPrevious).not.toHaveBeenCalled()
  })

  it('does nothing when the system takes the touch over (pointercancel)', () => {
    const { onNext } = renderSteps()
    const image = picture()

    pointer(image, 'pointerdown', { x: 300 })
    pointer(image, 'pointermove', { x: 200 })
    pointer(image, 'pointercancel', { x: 200 })
    pointer(image, 'pointerup', { x: 200 })

    expect(onNext).not.toHaveBeenCalled()
  })

  it('stays where it is at an end: no step past the first or the last one', () => {
    asTouchScreen()
    const onPrevious = jest.fn()
    renderWithTheme(<ImageViewer {...base} steps={steps(onPrevious, null)} />)

    swipe(picture(), { x: 300 }, { x: 200 })

    expect(onPrevious).not.toHaveBeenCalled()
  })

  it('does not step on a swipe over a PDF', () => {
    asTouchScreen()
    const { onNext } = { onNext: jest.fn() }
    renderWithTheme(
      <ImageViewer
        {...base}
        src="blob:doc"
        isDocument
        steps={steps(jest.fn(), onNext)}
      />
    )

    swipe(screen.getByTestId('pdf-viewer-frame'), { x: 300 }, { x: 200 })

    expect(onNext).not.toHaveBeenCalled()
  })

  it('does not step on a swipe that starts on the video (its seek bar, its volume)', () => {
    asTouchScreen()
    const onNext = jest.fn()
    renderWithTheme(
      <ImageViewer
        {...base}
        src="blob:clip"
        video={video()}
        steps={steps(jest.fn(), onNext)}
      />
    )

    const clip = document.querySelector('video')
    if (!clip) throw new Error('no video in the viewer')
    swipe(clip, { x: 300 }, { x: 200 })

    expect(onNext).not.toHaveBeenCalled()
  })

  it('still steps with the arrows and the keys', () => {
    const { onNext, onPrevious } = renderSteps()

    fireEvent.click(screen.getByLabelText('Next image'))
    expect(onNext).toHaveBeenLastCalledWith('pointer')
    fireEvent.click(screen.getByLabelText('Previous image'))
    expect(onPrevious).toHaveBeenLastCalledWith('pointer')
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(onNext).toHaveBeenLastCalledWith('keyboard')
  })

  // Need of 2026-12-03: a reader who pinched to zoom the picture moves around
  // it with one finger. While the page is zoomed (`visualViewport.scale` > 1)
  // that finger pans the page: no step, and the viewer does not restrict
  // the pan. At scale 1 the horizontal pan is the swipe's. jsdom has no
  // `visualViewport`: it is faked here.
  describe('while the page is zoomed by a pinch', () => {
    let viewport: EventTarget & { scale: number }
    const setScale = (scale: number): void => {
      act(() => {
        viewport.scale = scale
        viewport.dispatchEvent(new Event('resize'))
      })
    }
    // jsdom computes no `touch-action`: read it from the rules of the page
    const panAllowed = (): string | null =>
      valueOf(screen.getByTestId('image-viewer-backdrop'), 'touch-action')

    beforeEach(() => {
      viewport = Object.assign(new EventTarget(), { scale: 1 })
      Object.defineProperty(window, 'visualViewport', {
        value: viewport,
        configurable: true
      })
    })
    afterEach(() => {
      Reflect.deleteProperty(window, 'visualViewport')
    })

    it('does not step on a horizontal swipe, it is a pan of the picture', () => {
      const { onNext, onPrevious } = renderSteps()
      setScale(2)

      swipe(picture(), { x: 300 }, { x: 200 })
      swipe(picture(), { x: 100 }, { x: 200 })

      expect(onNext).not.toHaveBeenCalled()
      expect(onPrevious).not.toHaveBeenCalled()
    })

    it('does not restrict the pan of the finger', () => {
      renderSteps()
      setScale(2)

      expect([null, 'auto']).toContain(panAllowed())
    })

    it('steps on a swipe at scale 1, and the horizontal pan is the swipe', () => {
      const { onNext } = renderSteps()

      swipe(picture(), { x: 300 }, { x: 200 })

      expect(onNext).toHaveBeenCalledTimes(1)
      expect(panAllowed()).toMatch(/pan-y/)
      expect(panAllowed()).not.toMatch(/pan-x/)
    })

    it('gives the swipe back once the page is back at scale 1', () => {
      const { onNext } = renderSteps()
      setScale(2)
      setScale(1)

      swipe(picture(), { x: 300 }, { x: 200 })

      expect(onNext).toHaveBeenCalledTimes(1)
      expect(panAllowed()).toMatch(/pan-y/)
      expect(panAllowed()).not.toMatch(/pan-x/)
    })
  })

  it('swipes as ever where the browser has no visualViewport', () => {
    const { onNext } = renderSteps()

    expect(window.visualViewport).toBeUndefined()
    swipe(picture(), { x: 300 }, { x: 200 })

    expect(onNext).toHaveBeenCalledTimes(1)
  })

  describe('the arrows', () => {
    // A box that leaves the flow of the row (absolute or fixed), or one of
    // the boxes around it that does, takes no width from the picture
    const leavesTheRow = (arrow: HTMLElement, on: typeof PHONE): boolean => {
      const backdrop = screen.getByTestId('image-viewer-backdrop')
      for (
        let at: Element | null = arrow;
        at && at !== backdrop;
        at = at.parentElement
      ) {
        const position = valueOf(at, 'position', { screen: on })
        if (position === 'absolute' || position === 'fixed') return true
      }
      return false
    }

    it.each(['Previous image', 'Next image'])(
      'the %s arrow takes no width from the picture',
      label => {
        renderSteps()

        expect(leavesTheRow(screen.getByLabelText(label), PHONE)).toBe(true)
      }
    )

    it.each(['Previous image', 'Next image'])(
      'with a mouse the %s arrow keeps its place beside the picture',
      label => {
        renderWithTheme(
          <ImageViewer {...base} steps={steps(jest.fn(), jest.fn())} />
        )

        expect(leavesTheRow(screen.getByLabelText(label), DESKTOP)).toBe(false)
      }
    )
  })
})

// Need of 2026-12-03 (Emil audit, notch): the page is drawn under the notch
// (`viewport-fit=cover`, D634). The viewer is full screen: its title and its
// buttons keep clear of the notch and of the rounded corners, its picture of
// the home bar, as the side pane of ChatShell does.
describe('ImageViewer, the notch', () => {
  const asks = (
    element: Element,
    side: 'top' | 'bottom' | 'left' | 'right'
  ): boolean => keepsClearOf(element, side)

  beforeEach(() => {
    renderWithTheme(
      <ImageViewer {...base} steps={steps(jest.fn(), jest.fn())} />
    )
  })

  it('keeps the close button clear of the top and the right edge', () => {
    const close = screen.getByLabelText('Close')

    expect(asks(close, 'top')).toBe(true)
    expect(asks(close, 'right')).toBe(true)
  })

  it('keeps the title clear of the left edge', () => {
    expect(asks(screen.getByText('one.png'), 'left')).toBe(true)
  })

  it('keeps the picture clear of the home bar', () => {
    expect(asks(picture(), 'bottom')).toBe(true)
  })

  function picture(): HTMLElement {
    return screen.getByRole('img', { name: 'one' })
  }
})

// Need of 2026-12-03 (real Chromium capture, 375 px, pointer coarse): after a
// tap on Next, the Previous arrow had its dark disc and the Next arrow had
// none. On a touch screen an arrow keeps a dark disc (white icon readable
// over a light picture) at rest, tapped (the browser leaves `:hover` on),
// focused and disabled at an end. With a mouse nothing changes.
// jsdom applies no `:hover` nor media query: the spec reads the rules the
// button gets on a phone, a rule that names the state beating one that does
// not (it is the more specific), the last of each kind winning.
describe('ImageViewer, the dark disc of the arrows on a touch screen', () => {
  const STATES = [
    ['at rest', null],
    ['just tapped (hover)', ':hover'],
    ['focused', ':focus-visible'],
    ['pressed', ':active']
  ] as const

  /** Every rule that names `state` and sets a background, in sheet order. */
  function namedBackgrounds(
    arrow: HTMLElement,
    screenOf: typeof PHONE,
    state: string
  ): string[] {
    return rulesFor(arrow, { screen: screenOf, state })
      .filter(rule => rule.selectorText.includes(state))
      .map(rule => declared(rule, 'background-color'))
      .filter((value): value is string => value !== null)
  }

  const isDarkDisc = (value: string | null): boolean => {
    const rgba = /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(
      value ?? ''
    )
    if (!rgba) return false
    const [r, g, b] = [rgba[1], rgba[2], rgba[3]].map(Number)
    return (
      Number(rgba[4] ?? 1) >= 0.3 && Math.max(r ?? 255, g ?? 255, b ?? 255) < 80
    )
  }

  /** What the arrow is painted with in `state`: the rules that name the
   * state win over those that do not. */
  function paint(
    arrow: HTMLElement,
    screenOf: typeof PHONE,
    state: string | null
  ): string | null {
    const named = state ? namedBackgrounds(arrow, screenOf, state) : []
    return (
      named.at(-1) ?? valueOf(arrow, 'background-color', { screen: screenOf })
    )
  }

  function arrows(
    previous: jest.Mock | null,
    next: jest.Mock | null
  ): { previous: HTMLElement; next: HTMLElement } {
    renderWithTheme(<ImageViewer {...base} steps={steps(previous, next)} />)
    return {
      previous: screen.getByRole('button', { name: 'Previous image' }),
      next: screen.getByRole('button', { name: 'Next image' })
    }
  }

  for (const [name, state] of STATES) {
    it(`both arrows keep a dark disc on a touch screen, ${name}`, () => {
      const found = arrows(jest.fn(), jest.fn())

      expect({
        previous: isDarkDisc(paint(found.previous, PHONE, state)),
        next: isDarkDisc(paint(found.next, PHONE, state))
      }).toEqual({ previous: true, next: true })
    })
  }

  it('keeps the dark disc of an arrow disabled at an end, on a touch screen', () => {
    const { previous } = arrows(null, jest.fn())

    expect(previous.getAttribute('aria-disabled')).toBe('true')
    expect({
      rest: isDarkDisc(paint(previous, PHONE, null)),
      tapped: isDarkDisc(paint(previous, PHONE, ':hover'))
    }).toEqual({ rest: true, tapped: true })
  })

  it('draws no dark disc with a mouse, and keeps the usual hover', () => {
    const { previous } = arrows(jest.fn(), jest.fn())
    const hover = paint(previous, DESKTOP, ':hover')

    expect(isDarkDisc(paint(previous, DESKTOP, null))).toBe(false)
    expect(hover).not.toBeNull()
    expect(isDarkDisc(hover)).toBe(false)
  })
})
