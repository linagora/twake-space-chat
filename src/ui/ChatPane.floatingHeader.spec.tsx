/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

import { aMessage } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  DESKTOP,
  PHONE,
  anInfo,
  atWidth,
  channel,
  opened,
  renderPane,
  setUpChatPaneSpec,
  typeInto
} from '@/test/chatPaneSpec'
import { emittedCss, emittedRules } from '@/test/emittedCss'
import { headerFade, topStops } from '@/test/maskStops'

/*
 * The header of a room floats (design team, feedback room, 2026-12-09): no
 * solid band, no border; the messages scroll under it and fade out before
 * its content. Its actions sit in one rounded group. The pinned messages are
 * a pill of the same line (pin icon + first line of the shown pin) in place
 * of the banner under the header; below the `md` breakpoint just a pin icon
 * button in the group. Inside Twake Space the header stays as it is; a thread
 * keeps its PinnedBar (PinnedBar.thread.spec).
 */

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

const one = aMessage({ id: '$one', text: 'Pin one\nsecond line' })
const two = aMessage({ id: '$two', text: 'Pin two' })
const hello = aMessage({ id: '$hello', text: 'hello there' })
const FIVE = ['a', 'b', 'c', 'd', 'e'].map(word =>
  aMessage({ id: `$${word}`, text: `Pin ${word}` })
)

/** The pinned pill, by what a user perceives: a button naming the pins. */
const pill = (): HTMLElement =>
  within(screen.getByTestId('pane-header')).getByRole('button', {
    name: /chat\.pinned/
  })

/** The same, once the pins are fetched. */
const findPill = async (): Promise<HTMLElement> =>
  within(await screen.findByTestId('pane-header')).findByRole('button', {
    name: /chat\.pinned/
  })

/** The actions of the header, as a user finds them. */
const actionsOf = (): HTMLElement[] => [
  screen.getByTestId('start-call'),
  screen.getByTestId('header-search'),
  screen.getByTestId('header-more')
]

/** The backdrop filter of an element: jsdom drops it from the computed
 * style, so it is read from the CSS the element emitted. */
const backdropOf = (element: HTMLElement): string =>
  /(?:^|[{;\s])backdrop-filter\s*:\s*([^;}]+)/.exec(emittedCss(element))?.[1] ??
  ''

/** The `mask-image` an element emitted. */
const maskOf = (element: HTMLElement): string =>
  /mask-image\s*:\s*([^;}]+)/.exec(emittedCss(element))?.[1] ?? ''

/** The alphas of the colours in a paint (`rgba(r, g, b, a)`, or the
 * `rgba(var(--channel) / a)` of the theme); an opaque colour has none. */
const alphasIn = (paint: string): number[] =>
  [
    ...paint.matchAll(/rgba\([^)]*(?:\([^)]*\))?[^)]*?[,/]\s*([\d.]+)\s*\)/g)
  ].map(match => Number(match[1]))

/** Colours as `rgba(r,g,b,a)`, whether written `#rrggbbaa` or rewritten by
 * jsdom, and no space after a comma, so that a shadow compares whatever its
 * notation or layout; every value stays compared. */
const normalised = (css: string): string =>
  css
    .replace(
      /#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/gi,
      (_all, ...hex: string[]) => {
        const [r, g, b, a] = hex.slice(0, 4).map(h => parseInt(h, 16))
        return `rgba(${[r, g, b, (a ?? 0) / 255].map(String).join(',')})`
      }
    )
    .replace(/\s*,\s*/g, ',')
    .replace(
      /rgba\(([^)]*),([\d.]+)\)/g,
      (_all, rgb: string, alpha: string) =>
        `rgba(${rgb},${String(Math.round(Number(alpha) * 1000) / 1000)})`
    )
    .replace(/\s+/g, ' ')
    .trim()

/** The shadow of the two floating pills (design team, 2026-12-14). */
const PILL_SHADOW =
  '0 0 0 1px #0000000a, 0 2px 8px #0000000a, 0 4px 40px 8px #00000005'

/** In the dark scheme the black ring cannot be seen: the first layer is a
 * light one, the two others stay. */
const PILL_SHADOW_DARK =
  '0 0 0 1px #ffffff14, 0 2px 8px #0000000a, 0 4px 40px 8px #00000005'

/** The last box-shadow an element emitted at rest (not its focus ring), in
 * the rules of the dark scheme or in the others (the light scheme): jsdom
 * computes no scheme. */
const shadowOf = (element: HTMLElement, dark = false): string =>
  normalised(
    emittedRules(element)
      .filter(rule => {
        const selector = rule.split('{')[0] ?? ''
        return /dark/i.test(selector) === dark && !/focus/i.test(selector)
      })
      .flatMap(rule => [...rule.matchAll(/box-shadow\s*:\s*([^;}]+)/g)])
      .pop()?.[1] ?? ''
  )

/** Whether an element draws no border: jsdom resolves no `border`, so the
 * last `border` or `border-width` it emitted is read. */
const hasNoBorder = (element: HTMLElement): boolean => {
  const last = [
    ...emittedCss(element).matchAll(
      /(?:^|[{;\s])border(?:-width)?\s*:\s*([^;}]+)/g
    )
  ].pop()?.[1]
  return last === undefined || /^(none|0(px)?)(\s|$)/.test(last.trim())
}

/** The nearest box around every given element. */
function commonAncestor(elements: HTMLElement[]): HTMLElement {
  let box: HTMLElement | null = elements[0] ?? null
  while (box && !elements.every(element => box?.contains(element))) {
    box = box.parentElement
  }
  if (!box) throw new Error('no common ancestor')
  return box
}

const radiusOf = (element: HTMLElement): number =>
  parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0

describe('ChatPane, the header of a room floats over the conversation', () => {
  setUpChatPaneSpec()

  it('has no solid band and no border under it', async () => {
    renderPane({ room: channel(), info: anInfo(), hasCalls: true })

    await opened()
    const style = getComputedStyle(screen.getByTestId('pane-header'))
    expect(['', 'transparent', 'rgba(0, 0, 0, 0)']).toContain(
      style.backgroundColor
    )
    expect(style.getPropertyValue('border-bottom-style')).not.toBe('solid')
    expect(parseFloat(style.getPropertyValue('border-bottom-width')) || 0).toBe(
      0
    )
  })

  it('fades what scrolls under it out: the list mask is transparent at the top, opaque below the header', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    // Swann's mockup (2026-12-11): a mask on the list, not a blur
    const stops = topStops(maskOf(screen.getByTestId('timeline')))
    expect(stops[0]).toEqual([0, 0])
    expect(stops[stops.length - 1]?.[1]).toBe(1)
  })

  it('fades a message progressively behind the title, from 40 px above the foot of the header to 8 px below it (Swann, 2026-12-13)', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    // The header measures 56 px here
    expect(topStops(maskOf(screen.getByTestId('timeline')))).toEqual(
      headerFade(56)
    )
  })

  it('fades the same on a phone', async () => {
    atWidth(PHONE)
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    expect(topStops(maskOf(screen.getByTestId('timeline')))[0]).toEqual([0, 0])
  })

  it('draws the bars that float under the header on the paper of the theme', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })
    const field = await screen.findByRole('textbox', { name: 'chat.composer' })
    // A command that does not exist comes back as a problem bar
    typeInto(field, '/nope')
    fireEvent.click(await screen.findByTestId('composer-send'))

    const bars = await screen.findByTestId('floating-bars')
    expect(bars.getAttribute('data-testid')).toBe('floating-bars')
    expect(screen.getByTestId('floating-top').contains(bars)).toBe(true)
    expect(
      screen.getByTestId('pane-header').compareDocumentPosition(bars) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(bars.contains(screen.getByTestId('composer-problem'))).toBe(true)
    expect(getComputedStyle(bars).backgroundColor).toContain(
      '--twake-palette-background-paper'
    )
  })

  it('has no band of paper under the header while no bar shows', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    // Absent, or put away: either way no empty band of paper shows
    const bars = screen.queryByTestId('floating-bars')
    if (bars) expect(getComputedStyle(bars).display).toBe('none')
  })

  it('blurs nothing under the header: no blur band, no backdrop-filter layer in the floating top', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    const top = screen.getByTestId('floating-top')
    expect(screen.queryByTestId('floating-blur')).toBeNull()
    expect(screen.queryByTestId('floating-blur-layer')).toBeNull()
    // Only the glass of the actions and pills (inside the header) may filter
    const layers = [...top.querySelectorAll<HTMLElement>('*')].filter(
      element =>
        backdropOf(element) !== '' &&
        !screen.getByTestId('pane-header').contains(element)
    )
    expect(layers).toEqual([])
  })

  it('blurs nothing under the header on a phone either', async () => {
    atWidth(PHONE)
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    expect(screen.queryByTestId('floating-blur')).toBeNull()
  })

  it('has no blur veil behind the title alone any more', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    expect(screen.queryByTestId('title-blur')).toBeNull()
  })

  it('makes the group of actions translucent glass: a background under full strength, a blur', async () => {
    renderPane({ room: channel(), info: anInfo(), hasCalls: true })

    await opened()
    const group = screen.getByTestId('header-actions')
    const background = getComputedStyle(group).backgroundColor
    expect(background).not.toBe('')
    expect(alphasIn(background)).toEqual([expect.any(Number)])
    expect(alphasIn(background)[0]).toBeLessThan(1)
    expect(backdropOf(group)).toContain('blur(')
  })

  it('draws the group of actions with no border and the soft three-layer shadow', async () => {
    renderPane({ room: channel(), info: anInfo(), hasCalls: true })

    await opened()
    const group = screen.getByTestId('header-actions')
    expect(hasNoBorder(group)).toBe(true)
    expect(shadowOf(group)).toBe(normalised(PILL_SHADOW))
  })

  it('lights the first layer of the shadow of the group of actions in the dark scheme', async () => {
    renderPane({ room: channel(), info: anInfo(), hasCalls: true })

    await opened()
    expect(shadowOf(screen.getByTestId('header-actions'), true)).toBe(
      normalised(PILL_SHADOW_DARK)
    )
  })

  it('puts the call, the search and the « … » together in one rounded group', async () => {
    renderPane({ room: channel(), info: anInfo(), hasCalls: true })

    await opened()
    const actions = actionsOf()
    const group = commonAncestor(actions)
    expect(group).not.toBe(screen.getByTestId('pane-header'))
    expect(radiusOf(group)).toBeGreaterThanOrEqual(16)
    // The title is no part of the group
    expect(group.contains(screen.getByRole('heading', { level: 1 }))).toBe(
      false
    )
  })

  it('leaves the header of Twake Space as it is: no mask, no group', async () => {
    renderPane(
      { room: channel(), info: anInfo(), messages: [hello] },
      {
        isEmbedded: true
      }
    )

    await screen.findByText('hello there')
    expect(
      getComputedStyle(screen.getByTestId('timeline')).getPropertyValue(
        'mask-image'
      )
    ).toBe('')
    expect(
      within(screen.getByTestId('pane-header')).queryByRole('button', {
        name: /chat\.pinned/
      })
    ).toBeNull()
  })
})

describe('ChatPane, the pinned messages in the header line', () => {
  setUpChatPaneSpec()

  it('shows a pill with the first line of the pin, and no banner under the header', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [one, hello],
      pinnedIds: ['$one']
    })

    await screen.findByText('hello there')
    const chip = await findPill()
    expect(chip.textContent).toContain('Pin one')
    expect(chip.textContent).not.toContain('second line')
    expect(chip.getAttribute('aria-label') ?? chip.textContent).toContain(
      'Pin one'
    )
    expect(screen.queryByTestId('pinned-banner')).toBeNull()
  })

  it('makes the pill of the pins translucent glass: a background under full strength, a blur', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [one, hello],
      pinnedIds: ['$one']
    })

    const chip = await findPill()
    const background = getComputedStyle(chip).backgroundColor
    expect(background).not.toBe('')
    expect(alphasIn(background)).toEqual([expect.any(Number)])
    expect(alphasIn(background)[0]).toBeLessThan(1)
    expect(backdropOf(chip)).toContain('blur(')
  })

  it('draws the pill of the pins with no border and the soft three-layer shadow', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [one, hello],
      pinnedIds: ['$one']
    })

    const chip = await findPill()
    expect(hasNoBorder(chip)).toBe(true)
    expect(shadowOf(chip)).toBe(normalised(PILL_SHADOW))
  })

  it('lights the first layer of the shadow of the pill of the pins in the dark scheme', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [one, hello],
      pinnedIds: ['$one']
    })

    expect(shadowOf(await findPill(), true)).toBe(normalised(PILL_SHADOW_DARK))
  })

  it('sits in the header line, beside the actions', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [one],
      pinnedIds: ['$one'],
      hasCalls: true
    })

    const chip = await findPill()
    expect(screen.getByTestId('pane-header').contains(chip)).toBe(true)
    // Not inside the group of the actions: that one is the actions alone
    expect(commonAncestor(actionsOf()).contains(chip)).toBe(false)
  })

  it('names the attachment of a pin that has one', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [
        aMessage({
          id: '$file',
          text: '',
          attachment: {
            kind: 'file',
            name: 'agenda.pdf',
            mimeType: 'application/pdf',
            size: 10,
            isEncrypted: false,
            dimensions: null,
            duration: null
          }
        })
      ],
      pinnedIds: ['$file']
    })

    const chip = await findPill()
    expect(chip.textContent).toContain('agenda.pdf')
  })

  it('opens the pane of the pins on a click', async () => {
    const onShowPins = jest.fn()
    renderPane(
      {
        room: channel(),
        info: anInfo(),
        messages: [one, two],
        pinnedIds: ['$one', '$two']
      },
      { onShowPins }
    )

    fireEvent.click(await findPill())

    expect(onShowPins).toHaveBeenCalledTimes(1)
  })

  it('has no pill while the room has no pins', async () => {
    renderPane({ room: channel(), info: anInfo(), messages: [hello] })

    await screen.findByText('hello there')
    expect(
      within(screen.getByTestId('pane-header')).queryByRole('button', {
        name: /chat\.pinned/
      })
    ).toBeNull()
    expect(screen.queryByTestId('pinned-banner')).toBeNull()
  })

  it('keeps the counter with several pins, and the wheel browses them', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: FIVE,
      pinnedIds: FIVE.map(message => message.id)
    })

    const chip = await findPill()
    // The last pinned first
    expect(chip.textContent).toContain('Pin e')
    expect(chip.textContent).toContain('chat.pinnedOf {"index":1,"count":5}')

    fireEvent.wheel(chip, { deltaY: 100 })

    const next = pill()
    expect(next.textContent).toContain('Pin d')
    expect(next.textContent).toContain('chat.pinnedOf {"index":2,"count":5}')
  })
})

describe('ChatPane, the pinned messages below the md breakpoint', () => {
  setUpChatPaneSpec()

  it('shows no preview text: a pin icon button in the group of the actions opens the pane', async () => {
    atWidth(PHONE)
    const onShowPins = jest.fn()
    renderPane(
      {
        room: channel(),
        info: anInfo(),
        messages: [one, hello],
        pinnedIds: ['$one']
      },
      { onShowPins }
    )

    await screen.findByText('hello there')
    const button = await findPill()
    expect(screen.queryByText('Pin one')).toBeNull()
    expect(button.textContent).not.toContain('Pin one')
    // In the group of the actions, beside the « … »
    expect(
      commonAncestor([button, screen.getByTestId('header-more')])
    ).not.toBe(screen.getByTestId('pane-header'))

    fireEvent.click(button)

    expect(onShowPins).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('pinned-banner')).toBeNull()
  })

  it('has no pin button while the room has no pins', async () => {
    atWidth(PHONE)
    renderPane({ room: channel(), info: anInfo(), messages: [hello] })

    await screen.findByText('hello there')
    expect(
      within(screen.getByTestId('pane-header')).queryByRole('button', {
        name: /chat\.pinned/
      })
    ).toBeNull()
  })

  it('shows the preview again from the md breakpoint up', async () => {
    atWidth(DESKTOP)
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [one],
      pinnedIds: ['$one']
    })

    expect((await findPill()).textContent).toContain('Pin one')
  })
})
