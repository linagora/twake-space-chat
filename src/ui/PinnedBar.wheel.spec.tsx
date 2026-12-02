/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { entranceOf, preferReducedMotion } from '@/test/motion'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { PinnedBar } from './PinnedBar'
import { ChatAppProvider } from './chatAppContext'

// Clément, 2026-12-02: the mouse over the banner of the pinned messages, the
// wheel browses the pins (down: the next, up: the previous), with an
// animation, and the stepper follows. It only changes what the banner shows:
// the click keeps its behaviour (D853). Time is the fake clock: the specs
// leave a clearly long time (1 s) between two gestures and a clearly short
// one (none) inside a burst; `event.timeStamp` and the clock move together.

const SENT_AT = Date.now() - 2 * 3_600_000
const ROOT = '$root'

const mockSetSearchParams = jest.fn()
/** The message the address names (`?event=`), if any. */
let mockAddress = ''
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(mockAddress), mockSetSearchParams]
}))

type Kind = 'room' | 'thread'

function mount(
  kind: Kind,
  pinned: readonly Message[],
  /** Messages of the room that nobody pinned yet. */
  unpinned: readonly Message[] = []
): {
  analytics: InMemoryAnalytics
  onShowAll: jest.Mock
  repository: InMemoryChatRepository
  client: QueryClient
  /** Draws the bar again: it reads the address again. */
  redraw: () => void
} {
  const repository = new InMemoryChatRepository({
    messages: { '!r': [...pinned, ...unpinned] }
  })
  const client = new QueryClient()
  repository.pinnedIds.set('!r', pinned.map(message => message.id).toReversed())
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  const onShowAll = jest.fn()
  const tree = (): ReactElement => (
    <I18nProvider lang="en">
      <QueryClientProvider client={client}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          {kind === 'room' ? (
            <PinnedBar roomId="!r" onShowAll={onShowAll} />
          ) : (
            <PinnedBar roomId="!r" threadId={ROOT} />
          )}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  const { rerender } = renderWithTheme(tree())
  const redraw = (): void => {
    rerender(themed(tree()))
  }
  return { analytics, onShowAll, repository, client, redraw }
}

const pin = (word: string): Message =>
  ({
    ...aMessage({
      id: `$${word}`,
      senderName: 'Bob',
      text: `Pin ${word}`,
      sentAt: SENT_AT
    }),
    threadId: ROOT
  }) as Message
const WORDS = ['one', 'two', 'three', 'four', 'five']
const FIVE = WORDS.map(pin)

const button = (): HTMLElement => screen.getByTestId('pinned-banner')
/** The whole bar: the row that holds the button (and the list icon). */
const bar = (): HTMLElement => {
  const row = button().parentElement
  if (!row) throw new Error('no bar')
  return row
}
const segments = (): HTMLElement[] =>
  within(button()).queryAllByTestId('pinned-segment')
const activeRank = (): number =>
  segments().findIndex(s => s.getAttribute('aria-current') === 'true')
const counter = (n: number): HTMLElement =>
  within(button()).getByText(`${String(n)}/5`, { exact: true })

/** A wheel event whose `timeStamp` is the clock of the test. */
function wheel(
  target: Element,
  init: WheelEventInit & { times?: number } = {}
): void {
  const { times = 1, ...rest } = init
  for (let i = 0; i < times; i += 1) {
    const event = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      ...rest
    })
    Object.defineProperty(event, 'timeStamp', { value: performance.now() })
    fireEvent(target, event)
  }
}
const down = (target: Element = bar()): void => {
  wheel(target, { deltaY: 100 })
}
const up = (target: Element = bar()): void => {
  wheel(target, { deltaY: -100 })
}
/** A clearly long pause: the next gesture is a new one. */
const pause = (): void => {
  act(() => {
    jest.advanceTimersByTime(1000)
  })
}

beforeEach(() => {
  jest.useFakeTimers({ advanceTimers: true })
})
afterEach(() => {
  jest.useRealTimers()
  mockAddress = ''
  mockSetSearchParams.mockReset()
  preferReducedMotion(false)
})

async function ready(
  kind: Kind,
  pinned = FIVE,
  unpinned: readonly Message[] = []
): Promise<ReturnType<typeof mount>> {
  const rendered = mount(kind, pinned, unpinned)
  await screen.findByTestId('pinned-banner')
  pause()
  return rendered
}

describe.each<Kind>(['room', 'thread'])('PinnedBar wheel, in a %s', kind => {
  it('shows the next pin on a notch down: text, counter, stepper and name', async () => {
    await ready(kind)

    down()

    expect(button().textContent).toContain('Pin two')
    expect(counter(2)).toBeTruthy()
    expect(activeRank()).toBe(1)
    expect(button().getAttribute('aria-label')).toBe(
      'Pinned message, 2 of 5, Pin two'
    )
  })

  it('shows the previous pin on a notch up', async () => {
    await ready(kind)
    down()
    pause()
    down()
    pause()

    up()

    expect(button().textContent).toContain('Pin two')
    expect(counter(2)).toBeTruthy()
    expect(activeRank()).toBe(1)
  })

  it('takes 3 lines as a notch (Firefox), down and up', async () => {
    await ready(kind)

    wheel(bar(), { deltaY: 3, deltaMode: 1 })
    expect(counter(2)).toBeTruthy()
    pause()
    wheel(bar(), { deltaY: -3, deltaMode: 1 })

    expect(counter(1)).toBeTruthy()
    expect(button().textContent).toContain('Pin one')
  })

  it('listens on the whole bar, not only on the button', async () => {
    await ready(kind)

    // The bar around the button: the button is only as wide as its text
    wheel(bar(), { deltaY: 100 })

    expect(counter(2)).toBeTruthy()
  })

  it('stops at the first pin: a notch up on 1/5 stays on 1/5', async () => {
    await ready(kind)

    up()

    expect(counter(1)).toBeTruthy()
    expect(activeRank()).toBe(0)
  })

  it('stops at the last pin, with no wrap-around', async () => {
    await ready(kind)
    for (let step = 0; step < 4; step += 1) {
      down()
      pause()
    }
    expect(counter(5)).toBeTruthy()

    down()

    expect(counter(5)).toBeTruthy()
    expect(button().textContent).toContain('Pin five')
  })

  it('browses only: no change of address, no pinned_message_opened, no pane', async () => {
    const { analytics, onShowAll } = await ready(kind)

    down()
    pause()
    down()

    expect(counter(3)).toBeTruthy()
    expect(mockSetSearchParams).not.toHaveBeenCalled()
    expect(JSON.stringify(analytics)).not.toContain('pinned_message_opened')
    expect(onShowAll).not.toHaveBeenCalled()
  })

  it('does not move on one tiny delta', async () => {
    await ready(kind)

    wheel(bar(), { deltaY: 2 })

    expect(counter(1)).toBeTruthy()
  })

  it('adds small trackpad deltas up to one step', async () => {
    await ready(kind)

    // 60 events of 2 px, all in one instant: one step, not sixty
    wheel(bar(), { deltaY: 2, times: 60 })

    expect(counter(2)).toBeTruthy()
  })

  it('does not race through the pins in one fast burst (inertia)', async () => {
    await ready(kind)

    down()
    wheel(bar(), { deltaY: 100, times: 9 })

    expect(counter(2)).toBeTruthy()
  })

  it('steps again on a next notch, after the pause', async () => {
    await ready(kind)
    wheel(bar(), { deltaY: 100, times: 10 })
    expect(counter(2)).toBeTruthy()

    pause()
    down()

    expect(counter(3)).toBeTruthy()
  })

  it('a change of direction forgets what was added up, it is not only subtracted', async () => {
    await ready(kind)
    // How many events of 2 px make one step, found without pinning it
    let events = 0
    while (!within(button()).queryByText('2/5')) {
      wheel(bar(), { deltaY: 2 })
      events += 1
      if (events > 500) throw new Error('never steps')
    }
    expect(events).toBeGreaterThan(2)
    pause()

    // Almost a step down, one up, almost a step down again: a sum that was
    // only subtracted from would reach the step here, a sum started again
    // is far from it
    wheel(bar(), { deltaY: 2, times: events - 1 })
    wheel(bar(), { deltaY: -2 })
    wheel(bar(), { deltaY: 2, times: events - 1 })
    expect(counter(2)).toBeTruthy()

    // The sum is alive: what is still missing makes the step
    wheel(bar(), { deltaY: 2 })
    expect(counter(3)).toBeTruthy()
  })

  it('ignores ctrl + wheel (zoom)', async () => {
    await ready(kind)

    wheel(bar(), { deltaY: 100, ctrlKey: true })

    expect(counter(1)).toBeTruthy()
  })

  it('ignores a mostly horizontal wheel', async () => {
    await ready(kind)

    wheel(bar(), { deltaX: 100, deltaY: 5 })
    wheel(bar(), { deltaX: 100, deltaY: 0 })

    expect(counter(1)).toBeTruthy()
  })

  // The vertical part alone is a step: only the wider horizontal part says no
  it('ignores a wheel more horizontal than vertical whose vertical part would step', async () => {
    await ready(kind)

    wheel(bar(), { deltaX: 300, deltaY: 100 })
    expect(counter(1)).toBeTruthy()

    down()
    pause()
    expect(counter(2)).toBeTruthy()
    wheel(bar(), { deltaX: 300, deltaY: -100 })

    expect(counter(2)).toBeTruthy()
  })

  it('does nothing with one pin', async () => {
    await ready(kind, [pin('one')])

    down()
    pause()
    up()

    expect(button().textContent).toContain('Pin one')
    expect(within(button()).queryByText(/\d+\/\d+/)).toBeNull()
    expect(segments()).toHaveLength(1)
  })

  it('still steps with reduced motion', async () => {
    preferReducedMotion(true)
    await ready(kind)

    down()

    expect(counter(2)).toBeTruthy()
  })
})

describe('PinnedBar wheel, the click after browsing', () => {
  it('in a room: opens the pane (D853), as before', async () => {
    const { onShowAll } = await ready('room')
    down()

    fireEvent.click(button())

    expect(onShowAll).toHaveBeenCalledTimes(1)
  })

  it('in a thread: opens the quick menu with the browsed pin selected', async () => {
    await ready('thread')
    down()
    pause()
    down()

    fireEvent.click(button())

    const menu = await screen.findByRole('menu')
    const rows = within(menu).getAllByRole('menuitem')
    const selected = rows.filter(
      row =>
        row.getAttribute('aria-selected') === 'true' ||
        row.classList.contains('Mui-selected')
    )
    expect(selected).toHaveLength(1)
    expect(selected[0]?.textContent).toContain('Pin three')
  })
})

describe('PinnedBar wheel, the list icon of a room', () => {
  it('a wheel on the icon steps too', async () => {
    await ready('room')

    down(screen.getByTestId('pinned-list'))

    expect(counter(2)).toBeTruthy()
  })
})

type Part = 'line' | 'stepper' | 'any'

/** What belongs to the stepper: the segments and every element holding them. */
function stepperParts(): Element[] {
  const inButton = Array.from(button().querySelectorAll('*'))
  return inButton.filter(
    element =>
      element.matches('[data-testid="pinned-segment"]') ||
      element.querySelector('[data-testid="pinned-segment"]')
  )
}

/**
 * The entrance running in the bar, if any, and the keyframes it names.
 * `part` tells the text line (the default, what the motion specs look at)
 * from the stepper of segments.
 */
function entranceNow(part: Part = 'line'): { ms: number; from: string } | null {
  const stepper = stepperParts()
  const holders = [bar(), ...Array.from(bar().querySelectorAll('*'))].filter(
    element => {
      const isStepper = stepper.includes(element)
      // The bar and the button hold the segments, without being the stepper
      const holdsStepper = element.contains(stepper[0] ?? null)
      if (part === 'any') return true
      if (part === 'stepper') return isStepper
      return !isStepper && !holdsStepper
    }
  )
  const found = holders.map(entranceOf).find(motion => motion !== null)
  if (!found) return null
  // Emotion writes its rules through the CSSOM: read the style sheets
  const css = Array.from(document.styleSheets)
    .flatMap(sheet => Array.from(sheet.cssRules))
    .map(rule => rule.cssText)
    .join('\n')
  const at = css.indexOf(`@keyframes ${found.property}`)
  return { ms: found.ms, from: at < 0 ? '' : css.slice(at, at + 300) }
}

/** The first offset of the `transform` the keyframes start from. */
const offsetOf = (from: string): number =>
  Number(
    /transform:[^;}]*?(-?\d*\.?\d+)(?:px|%|rem|em)/.exec(
      from.replace(/translate(?:Y|3d)?\(\s*0(?:px)?\s*,?\s*/g, 'translateY(')
    )?.[1] ?? 'NaN'
  )

// D34: `transform` and `opacity` only, under 300 ms; nothing on first render.
describe('PinnedBar wheel, its motion', () => {
  const entrance = entranceNow
  it('animates nothing when first drawn', async () => {
    await ready('room')

    expect(entrance()).toBeNull()
  })

  it('brings the new text in by opacity and transform, in under 300 ms', async () => {
    await ready('room')

    down()

    const arriving = entrance()
    expect(arriving).not.toBeNull()
    expect(arriving?.ms).toBeGreaterThan(0)
    expect(arriving?.ms).toBeLessThan(300)
    expect(arriving?.from).toMatch(/opacity:\s*0/)
    expect(arriving?.from).toMatch(/transform:/)
    // Nothing else moves: no width, height, margin, top, left
    expect(arriving?.from).not.toMatch(/(width|height|margin|top|left)\s*:/)
  })

  it('comes from below going down, from above going up', async () => {
    await ready('room')

    down()
    const goingDown = offsetOf(entrance()?.from ?? '')
    pause()
    up()
    const goingUp = offsetOf(entrance()?.from ?? '')

    // translateY > 0 starts below its place, < 0 above
    expect(goingDown).toBeGreaterThan(0)
    expect(goingUp).toBeLessThan(0)
  })
})

describe('PinnedBar wheel, a pin added by someone else', () => {
  const SIX = pin('six')
  const total = (n: number, of: number): HTMLElement =>
    within(button()).getByText(`${String(n)}/${String(of)}`, { exact: true })

  /** Someone pins `SIX`: the shown pin stays, its place becomes 1/6 + 1. */
  async function pinSix(
    rendered: Awaited<ReturnType<typeof ready>>
  ): Promise<void> {
    const { repository, client } = rendered
    repository.pinnedIds.set('!r', [
      ...(repository.pinnedIds.get('!r') ?? []),
      SIX.id
    ])
    await act(async () => {
      await client.invalidateQueries()
    })
  }

  // Open question: a banner nobody browsed follows the newest pin (the code
  // says « until the user picks another »), so the shown pin changes here;
  // what the need fixes is that the arrival of a pin plays no entrance.
  it('plays no entrance when a pin arrives on a banner nobody browsed', async () => {
    const rendered = await ready('room', FIVE, [SIX])
    expect(entranceNow()).toBeNull()

    await pinSix(rendered)

    expect(await within(button()).findByText('1/6')).toBeTruthy()
    expect(entranceNow()).toBeNull()
  })

  it('keeps the shown pin and its animation after the user browsed', async () => {
    const rendered = await ready('room', FIVE, [SIX])
    down()
    pause()
    expect(total(2, 5)).toBeTruthy()
    const line = within(button()).getByText('Pin two')
    const before = entranceNow()

    await pinSix(rendered)

    expect(await within(button()).findByText('3/6')).toBeTruthy()
    expect(button().textContent).toContain('Pin two')
    // The same line of text: not drawn again, so not played again
    expect(within(button()).getByText('Pin two')).toBe(line)
    expect(entranceNow()).toEqual(before)
  })
})

describe('PinnedBar wheel, a pin opened through the address', () => {
  // Only a wheel step animates (Clément, 2026-12-02): a pin shown by `?event=`
  // (a link, a card of the pane) just shows, even one the wheel reached before.
  it('shows a pin reached by the wheel without an entrance when the address brings it back', async () => {
    const { redraw } = await ready('room')
    down()
    expect(counter(2)).toBeTruthy()

    mockAddress = 'event=%24four'
    redraw()
    expect(counter(4)).toBeTruthy()
    expect(entranceNow()).toBeNull()

    mockAddress = 'event=%24two'
    redraw()

    expect(counter(2)).toBeTruthy()
    expect(button().textContent).toContain('Pin two')
    expect(entranceNow()).toBeNull()
  })
})

describe('PinnedBar wheel, the quick menu of a thread', () => {
  it('a wheel inside the open menu does not browse the banner', async () => {
    await ready('thread')
    fireEvent.click(button())
    const menu = await screen.findByRole('menu')
    const row = within(menu).getAllByRole('menuitem')[0]
    if (!row) throw new Error('no row')

    down(row)
    pause()
    down(menu)

    expect(counter(1)).toBeTruthy()
    expect(button().textContent).toContain('Pin one')
  })
})

const SEVEN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'].map(pin)
const counterOf = (n: number, of: number): HTMLElement =>
  within(button()).getByText(`${String(n)}/${String(of)}`, { exact: true })
/** Wheel steps down, each after a pause: the gesture is a new one each time. */
function stepDown(times: number): void {
  for (let i = 0; i < times; i += 1) {
    down()
    pause()
  }
}
function expectWindow(): void {
  expect(segments().length).toBeLessThanOrEqual(4)
  expect(
    segments().filter(s => s.getAttribute('aria-current') === 'true')
  ).toHaveLength(1)
}

// Seen in a real browser (2026-12-02): with 7 pins the bottom segment was
// solid at every step from the 4th pin, the stepper looked stuck. When a
// step moves the window of 4 segments, they slide in the way of the step.
describe('PinnedBar wheel, the stepper window of 7 pins', () => {
  it('slides the segments in from below when a step down moves the window (4 to 5)', async () => {
    await ready('room', SEVEN)
    stepDown(3)
    expect(counterOf(4, 7)).toBeTruthy()
    expect(entranceNow('stepper')).toBeNull()

    down()

    expect(counterOf(5, 7)).toBeTruthy()
    const sliding = entranceNow('stepper')
    expect(sliding).not.toBeNull()
    expect(sliding?.ms).toBeGreaterThan(0)
    expect(sliding?.ms).toBeLessThan(300)
    expect(sliding?.from).toMatch(/transform:/)
    expect(sliding?.from).not.toMatch(/(width|height|margin|top|left)\s*:/)
    expect(offsetOf(sliding?.from ?? '')).toBeGreaterThan(0)
    expectWindow()
  })

  it('slides the segments in from above when a step up moves the window (5 to 4)', async () => {
    await ready('room', SEVEN)
    stepDown(4)
    expect(counterOf(5, 7)).toBeTruthy()

    up()

    expect(counterOf(4, 7)).toBeTruthy()
    const sliding = entranceNow('stepper')
    expect(sliding).not.toBeNull()
    expect(sliding?.ms).toBeLessThan(300)
    expect(sliding?.from).toMatch(/transform:/)
    expect(sliding?.from).not.toMatch(/(width|height|margin|top|left)\s*:/)
    expect(offsetOf(sliding?.from ?? '')).toBeLessThan(0)
    expectWindow()
  })

  it('slides again on the next step down that moves the window (5 to 6)', async () => {
    await ready('room', SEVEN)
    stepDown(4)

    down()

    expect(counterOf(6, 7)).toBeTruthy()
    expect(offsetOf(entranceNow('stepper')?.from ?? '')).toBeGreaterThan(0)
    expectWindow()
  })

  it('does not slide them on a step inside the window (1 to 2), the text still animates', async () => {
    await ready('room', SEVEN)

    down()

    expect(counterOf(2, 7)).toBeTruthy()
    expect(entranceNow('stepper')).toBeNull()
    expect(entranceNow('line')).not.toBeNull()
    expect(activeRank()).toBe(1)
  })

  it('does not slide them inside the window going up (4 to 3)', async () => {
    await ready('room', SEVEN)
    stepDown(3)

    up()

    expect(counterOf(3, 7)).toBeTruthy()
    expect(entranceNow('stepper')).toBeNull()
  })

  it('does not slide them when first drawn', async () => {
    await ready('room', SEVEN)

    expect(entranceNow('any')).toBeNull()
    expectWindow()
  })

  it('does not slide them when a pin added by someone moves the window', async () => {
    const EIGHT = pin('eight')
    const { repository, client } = await ready('room', SEVEN, [EIGHT])
    stepDown(3)
    expect(counterOf(4, 7)).toBeTruthy()

    // The new pin goes before the shown one: 4/7 becomes 5/8, no wheel step
    repository.pinnedIds.set('!r', [
      ...(repository.pinnedIds.get('!r') ?? []),
      EIGHT.id
    ])
    await act(async () => {
      await client.invalidateQueries()
    })

    expect(await within(button()).findByText('5/8')).toBeTruthy()
    expect(button().textContent).toContain('Pin four')
    expect(entranceNow('stepper')).toBeNull()
    expectWindow()
  })

  it('does not slide them again when a pin added by someone moves the window after a step', async () => {
    const EIGHT = pin('eight')
    const { repository, client } = await ready('room', SEVEN, [EIGHT])
    stepDown(3)
    down()
    expect(counterOf(5, 7)).toBeTruthy()
    // The step that moved the window slid the stepper
    expect(entranceNow('stepper')).not.toBeNull()

    // 5/7 becomes 6/8: the window moves again, but no wheel step made it
    repository.pinnedIds.set('!r', [
      ...(repository.pinnedIds.get('!r') ?? []),
      EIGHT.id
    ])
    await act(async () => {
      await client.invalidateQueries()
    })

    expect(await within(button()).findByText('6/8')).toBeTruthy()
    expect(button().textContent).toContain('Pin five')
    expect(entranceNow('stepper')).toBeNull()
    expectWindow()
  })

  it('does not slide them when the address brings a pin (?event=)', async () => {
    const { redraw } = await ready('room', SEVEN)

    mockAddress = 'event=%24five'
    redraw()

    expect(counterOf(5, 7)).toBeTruthy()
    expect(entranceNow('any')).toBeNull()
    expectWindow()
  })

  it('does not slide them when the menu of a thread picks a pin', async () => {
    await ready('thread', SEVEN)
    fireEvent.click(button())
    const menu = await screen.findByRole('menu')
    const row = within(menu)
      .getAllByRole('menuitem')
      .find(item => item.textContent.includes('Pin five'))
    if (!row) throw new Error('no row')

    fireEvent.click(row)

    expect(entranceNow('any')).toBeNull()
  })
})

describe('PinnedBar wheel, a pin reached by the wheel then unpinned', () => {
  it('falls back to another pin without an entrance', async () => {
    const { repository, client } = await ready('room')
    down()
    pause()
    expect(button().textContent).toContain('Pin two')

    repository.pinnedIds.set(
      '!r',
      (repository.pinnedIds.get('!r') ?? []).filter(id => id !== '$two')
    )
    await act(async () => {
      await client.invalidateQueries()
    })

    expect(await within(button()).findByText(/\/4$/)).toBeTruthy()
    expect(button().textContent).not.toContain('Pin two')
    expect(entranceNow('any')).toBeNull()
  })

  it('falls back without sliding the stepper either, from a moved window', async () => {
    const { repository, client } = await ready('room', SEVEN)
    stepDown(4)
    expect(counterOf(5, 7)).toBeTruthy()

    repository.pinnedIds.set(
      '!r',
      (repository.pinnedIds.get('!r') ?? []).filter(id => id !== '$five')
    )
    await act(async () => {
      await client.invalidateQueries()
    })

    expect(await within(button()).findByText(/\/6$/)).toBeTruthy()
    expect(entranceNow('any')).toBeNull()
  })
})

describe('PinnedBar, beside a long pin', () => {
  it('keeps the stepper column at its width: it does not shrink', async () => {
    const long: Message = {
      ...pin('long'),
      text: `Pin ${'very long text '.repeat(40)}`
    }
    await ready('room', [...FIVE.slice(0, 4), long])

    const column = segments()[0]?.parentElement?.parentElement
    if (!column || column.parentElement !== button())
      throw new Error('no stepper column')
    const style = getComputedStyle(column)

    expect(style.flexShrink === '0' || style.flex === 'none').toBe(true)
  })
})
