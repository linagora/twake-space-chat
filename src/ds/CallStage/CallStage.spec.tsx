/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallStage } from './CallStage'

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
