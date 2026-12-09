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
import { emittedCss } from '@/test/emittedCss'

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

/** The radius, in px, of the blur behind an element. */
const blurRadiusOf = (element: HTMLElement): number =>
  Number(/blur\(\s*([\d.]+)px/.exec(backdropOf(element))?.[1] ?? NaN)

/** The mask of an element, read from the CSS it emitted. */
const maskOf = (element: HTMLElement): string =>
  /(?:^|[{;\s])mask-image\s*:\s*([^;}]+)/.exec(emittedCss(element))?.[1] ?? ''

/** The alphas of the colours in a paint (`rgba(r, g, b, a)`, or the
 * `rgba(var(--channel) / a)` of the theme); an opaque colour has none. */
const alphasIn = (paint: string): number[] =>
  [
    ...paint.matchAll(/rgba\([^)]*(?:\([^)]*\))?[^)]*?[,/]\s*([\d.]+)\s*\)/g)
  ].map(match => Number(match[1]))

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

  it('lets the messages scroll under it, all across: the list has no mask at its top', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    // No transparent layer at the top of the mask: the messages show under
    // the header, but behind its title and pills (their own paper)
    expect(
      getComputedStyle(screen.getByTestId('timeline')).getPropertyValue(
        'mask-image'
      )
    ).not.toMatch(
      /linear-gradient\(to bottom,\s*(transparent|rgba\(0, 0, 0, 0\))/
    )
    // They still start below the floating block (its height is the padding)
    expect(screen.getByTestId('floating-top')).toBeTruthy()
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

  it('draws one blur under the header, hidden from assistive tech and out of the way of the pointer', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    const top = screen.getByTestId('floating-top')
    const blurs = top.querySelectorAll<HTMLElement>(
      '[data-testid="floating-blur"]'
    )
    expect(blurs).toHaveLength(1)
    const blur = blurs[0]
    if (!blur) throw new Error('floating-blur missing')
    expect(blur.getAttribute('aria-hidden')).toBe('true')
    expect(getComputedStyle(blur).pointerEvents).toBe('none')
    expect(getComputedStyle(blur).position).toBe('absolute')
    // Full width of the conversation (the vertical reach is checked in e2e)
    expect(emittedCss(blur)).toMatch(
      /width:\s*100%|left:\s*0(px)?;[^}]*right:\s*0|inset:\s*0/
    )
  })

  it('stacks five blur layers whose radius doubles, the strongest reaching the top', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    const layers = within(screen.getByTestId('floating-blur')).getAllByTestId(
      'floating-blur-layer'
    )
    expect(layers).toHaveLength(5)
    const radii = layers.map(layer => blurRadiusOf(layer))
    radii.forEach(radius => {
      expect(radius).toBeGreaterThan(0)
    })
    radii.slice(1).forEach((radius, index) => {
      expect(radius).toBeGreaterThan(radii[index] ?? Infinity)
    })
    expect(radii[radii.length - 1]).toBeGreaterThanOrEqual(12)
    // Each layer is masked to its band, from the top down to transparent
    layers.forEach(layer => {
      const mask = maskOf(layer)
      expect(mask).toContain('linear-gradient(to top')
      expect(mask).toContain('transparent')
    })
  })

  it('tints the blur with the background colour, fading to nothing', async () => {
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [hello],
      hasCalls: true
    })

    await screen.findByText('hello there')
    const blur = screen.getByTestId('floating-blur')
    const fades = [blur, ...blur.querySelectorAll<HTMLElement>('*')].flatMap(
      element =>
        [
          ...emittedCss(element).matchAll(
            /(?:^|[{;\s])background(?:-image)?\s*:\s*([^;}]*linear-gradient[^;}]*)/g
          )
        ].map(match => match[1] ?? '')
    )
    expect(
      fades.some(
        fade =>
          alphasIn(fade).some(alpha => alpha < 1) ||
          fade.includes('transparent')
      )
    ).toBe(true)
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

  it('draws no blur band inside Twake Space either', async () => {
    renderPane(
      { room: channel(), info: anInfo(), messages: [hello] },
      { isEmbedded: true }
    )

    await screen.findByText('hello there')
    expect(screen.queryByTestId('floating-blur')).toBeNull()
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
