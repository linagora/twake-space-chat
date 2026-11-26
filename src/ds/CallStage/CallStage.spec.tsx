/** @jest-environment jsdom */
import createCache from '@emotion/cache'
import { CacheProvider } from '@emotion/react'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { createPortal } from 'react-dom'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallStage, tileWidth } from './CallStage'

jest.mock('@linagora/twake-icons', () => ({ Icon: () => null }))

function renderControl(load: () => Promise<() => string>): void {
  renderWithTheme(
    <CallStage
      label="Call"
      controlsLabel="Controls"
      tiles={[]}
      controls={[
        {
          label: 'Microphone',
          icon: null,
          onClick: () => undefined,
          menu: { label: 'Options', 'data-testid': 'options', load }
        },
        { label: 'Leave', icon: null, onClick: () => undefined }
      ]}
    />
  )
}

describe('the arrow of a call control', () => {
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = (): void => undefined
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
  })

  test('only a control with options has one', () => {
    renderControl(() => Promise.resolve(() => ''))

    expect(screen.getAllByTestId('options')).toHaveLength(1)
  })

  test('opens its menu once its content is read, not before', async () => {
    let answer: (content: () => string) => void = () => undefined
    renderControl(
      () =>
        new Promise(resolve => {
          answer = resolve
        })
    )

    fireEvent.click(screen.getByTestId('options'))
    expect(screen.queryByRole('menu')).toBeNull()

    answer(() => 'Fake microphone')
    expect(await screen.findByText('Fake microphone')).toBeTruthy()
    expect(screen.getByTestId('options').getAttribute('aria-expanded')).toBe(
      'true'
    )
  })

  test('Escape closes it', async () => {
    renderControl(() => Promise.resolve(() => 'Fake microphone'))

    fireEvent.click(screen.getByTestId('options'))
    fireEvent.keyDown(await screen.findByRole('menu'), { key: 'Escape' })

    expect(screen.getByTestId('options').getAttribute('aria-expanded')).toBe(
      'false'
    )
  })
})

describe('the tiles of a call in a small window', () => {
  // The browser reports the grid 611.7 px wide; clientWidth rounds it to 612
  beforeEach(() => {
    globalThis.ResizeObserver = class {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe = (target: Element): void => {
        Object.defineProperty(target, 'clientWidth', { value: 612 })
        Object.defineProperty(target, 'clientHeight', { value: 400 })
        const box = [{ inlineSize: 611.7, blockSize: 400 }]
        const entry: ResizeObserverEntry = {
          target,
          contentRect: {
            ...{ x: 0, y: 0, top: 0, left: 0, right: 611.7, bottom: 400 },
            width: 611.7,
            height: 400,
            toJSON: () => ({})
          },
          contentBoxSize: box,
          borderBoxSize: box,
          devicePixelContentBoxSize: []
        }
        this.callback([entry], this)
      }
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
  })

  function renderThree(): void {
    renderWithTheme(
      <CallStage
        label="Call"
        controlsLabel="Controls"
        fills="always"
        controls={[]}
        tiles={['a', 'b', 'c'].map(id => ({
          id,
          name: id,
          video: null,
          avatar: null,
          isSpeaking: false,
          statusLabel: null
        }))}
      />
    )
  }

  test('two tiles and the gap fit in the real width of the grid', () => {
    renderThree()

    for (const tile of screen.getAllByTestId('call-tile')) {
      const width = parseFloat(getComputedStyle(tile).width)
      expect(width).toBeGreaterThan(0)
      expect(2 * width + 8).toBeLessThanOrEqual(611.7)
    }
  })

  test('a column taller than the window keeps its top reachable', () => {
    renderThree()

    expect(getComputedStyle(screen.getByTestId('call-grid')).alignContent).toBe(
      'safe center'
    )
  })
})

describe('the tiles of a call that fills its window', () => {
  type Observer = typeof ResizeObserver

  /**
   * The ResizeObserver of one window of the browser: it measures the grid
   * `width` × `height` when observed, and again on `resize`.
   */
  function observerOf(
    width: number,
    height: number
  ): { Observer: Observer; resize: (width: number, height: number) => void } {
    const reports: ((width: number, height: number) => void)[] = []
    class Observer {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe = (target: Element): void => {
        const report = (w: number, h: number): void => {
          const box = [{ inlineSize: w, blockSize: h }]
          const entry: ResizeObserverEntry = {
            target,
            contentRect: {
              ...{ x: 0, y: 0, top: 0, left: 0, right: w, bottom: h },
              width: w,
              height: h,
              toJSON: () => ({})
            },
            contentBoxSize: box,
            borderBoxSize: box,
            devicePixelContentBoxSize: []
          }
          this.callback([entry], this)
        }
        reports.push(report)
        report(width, height)
      }
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
    return {
      Observer,
      resize: (w, h) => {
        act(() => {
          for (const report of reports) report(w, h)
        })
      }
    }
  }

  const stage = (
    <CallStage
      label="Call"
      controlsLabel="Controls"
      fills="always"
      controls={[]}
      tiles={['a', 'b', 'c', 'd'].map(id => ({
        id,
        name: id,
        video: null,
        avatar: null,
        isSpeaking: false,
        statusLabel: null
      }))}
    />
  )

  function widths(body: HTMLElement): number[] {
    const view = body.ownerDocument.defaultView ?? window
    return within(body)
      .getAllByTestId('call-tile')
      .map(tile => parseFloat(view.getComputedStyle(tile).width))
  }

  /**
   * Another window of the browser (the one a call pops out into), with its
   * own ResizeObserver; the stage is drawn into its document as PipCall
   * does, by a portal, its styles in the head of that document.
   */
  function renderInAnotherWindow(Observer: Observer): HTMLElement {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    const other = frame.contentWindow as (Window & typeof globalThis) | null
    if (!other) throw new Error('jsdom gave the frame no window')
    other.ResizeObserver = Observer
    const cache = createCache({
      key: 'pip',
      container: other.document.head
    })
    renderWithTheme(
      <>
        {createPortal(
          <CacheProvider value={cache}>{stage}</CacheProvider>,
          other.document.body
        )}
      </>
    )
    return other.document.body
  }

  afterEach(() => {
    // The portal leaves the other window before that window goes
    cleanup()
    for (const frame of document.querySelectorAll('iframe')) frame.remove()
  })

  test('in the page, they take the largest size that fits its grid', () => {
    globalThis.ResizeObserver = observerOf(640, 480).Observer

    renderWithTheme(stage)

    expect(widths(document.body)).toEqual(
      Array.from({ length: 4 }, () => tileWidth(4, 640, 480))
    )
  })

  test('in another window, they take the largest size that fits the grid of that window', () => {
    // The page measures nothing useful: its tab is hidden, its one measure
    // was taken while the window was still tiny
    globalThis.ResizeObserver = observerOf(200, 60).Observer

    const body = renderInAnotherWindow(observerOf(640, 480).Observer)

    expect(widths(body)).toEqual(
      Array.from({ length: 4 }, () => tileWidth(4, 640, 480))
    )
  })

  test('in another window, they follow the resizing of that window', () => {
    globalThis.ResizeObserver = observerOf(200, 60).Observer
    const ofWindow = observerOf(640, 480)
    const body = renderInAnotherWindow(ofWindow.Observer)

    ofWindow.resize(900, 300)

    expect(widths(body)).toEqual(
      Array.from({ length: 4 }, () => tileWidth(4, 900, 300))
    )
  })
})

describe('the state of a call control', () => {
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = (): void => undefined
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
  })

  /** The tint of each control at rest, by its label. */
  function tints(): Record<string, string> {
    renderWithTheme(
      <CallStage
        label="Call"
        controlsLabel="Controls"
        tiles={[]}
        controls={[
          { label: 'On', icon: null, isPressed: true, onClick: jest.fn() },
          { label: 'Off', icon: null, isPressed: false, onClick: jest.fn() },
          { label: 'Plain', icon: null, onClick: jest.fn() },
          { label: 'Leave', icon: null, isDanger: true, onClick: jest.fn() }
        ]}
      />
    )
    return Object.fromEntries(
      ['On', 'Off', 'Plain', 'Leave'].map(name => [
        name,
        getComputedStyle(screen.getByRole('button', { name })).backgroundColor
      ])
    )
  }

  test('a microphone or a camera turned off has another tint than turned on', () => {
    const tint = tints()

    expect(tint.On).toBeTruthy()
    expect(tint.Off).toBeTruthy()
    expect(tint.Off).not.toBe(tint.On)
  })

  test('a control that is no toggle has the tint of one turned on, Leave its own', () => {
    const tint = tints()

    expect(tint.Plain).toBe(tint.On)
    expect(tint.Leave).not.toBe(tint.On)
    expect(tint.Leave).not.toBe(tint.Off)
  })
})
