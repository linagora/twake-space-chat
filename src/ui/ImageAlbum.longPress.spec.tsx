/** @jest-environment jsdom */
// Feedback of 2026-11-25 (Clément): on a touch screen every tile of an album
// showed its menu (quick reactions, Reply, « … ») at once. A touch screen has
// no hover: the way in is a long press, as for a message (D634). A finger
// held 500 ms on the image of a tile opens the menu of that tile's « … »,
// where the finger is; a short tap, a finger that scrolls and a held mouse
// open nothing, and no tile shows its menu at rest.
import { act, fireEvent, screen, within } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  // Each quick reaction its own label
  useI18n: () => ({
    t: (key: string, params?: { emoji?: string }) =>
      key === 'chat.react' ? `React with ${String(params?.emoji)}` : key,
    lang: 'en'
  })
}))

const ROOM = '!r'

const photo: Attachment = {
  kind: 'image',
  name: 'photo.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}

const anImage = (index: number): Message =>
  aMessage({
    id: `$i${String(index)}`,
    text: '',
    attachment: { ...photo, name: `photo-${String(index)}.png` },
    sentAt: index
  })

const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

/** The actions given to each image, by its id. */
let perMessage: Map<string, MessageActions>

/** An album of someone else, of three images. */
function renderAlbum(): void {
  stubMediaBrowser()
  perMessage = new Map()
  const messages = [1, 2, 3].map(anImage)
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      // The same actions at every render, so that a call is found again
      actionsFor={message => {
        const own = perMessage.get(message.id) ?? actions()
        perMessage.set(message.id, own)
        return own
      }}
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
}

/** A pointer event of `pointerType` (jsdom has no PointerEvent). */
function pointer(
  target: Element,
  type: string,
  { x = 0, y = 0, pointerType = 'touch' } = {}
): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y
  })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  fireEvent(target, event)
}

/** Holds the pointer on `target` for `ms`, then lifts it. */
function hold(
  target: Element,
  ms: number,
  point = { x: 120, y: 200 },
  pointerType = 'touch'
): void {
  pointer(target, 'pointerdown', { ...point, pointerType })
  act(() => {
    jest.advanceTimersByTime(ms)
  })
  pointer(target, 'pointerup', { ...point, pointerType })
}

/** The image of the tile at `index`, where the finger goes. */
function imageOf(index: number): HTMLElement {
  const tile = screen.getAllByTestId('album-tile')[index]
  if (!tile) throw new Error(`missing tile ${String(index)}`)
  return within(tile).getByRole('button', { name: 'chat.openImage' })
}

/** Every menu of actions open, the ones a later menu covers included. */
const openMenus = (): HTMLElement[] =>
  screen.queryAllByRole('menu', { name: 'chat.actions', hidden: true })

/**
 * « Reply » of the menu on screen, the one the finger can reach, tapped a
 * moment after the finger lifted: the click that ends the press itself is
 * swallowed (watchLongPress), a real tap on Reply comes later.
 */
function replyFromTheMenu(): void {
  act(() => {
    jest.advanceTimersByTime(400)
  })
  const menu = screen.getByRole('menu', { name: 'chat.actions' })
  fireEvent.click(within(menu).getByRole('menuitem', { name: 'chat.reply' }))
}

beforeEach(() => {
  jest.useFakeTimers()
  renderAlbum()
})
afterEach(() => {
  jest.useRealTimers()
})

describe('ImageAlbum, a long press on the image of a tile (D634)', () => {
  it('opens one menu of actions', () => {
    hold(imageOf(0), 600)

    expect(openMenus()).toHaveLength(1)
  })

  it('opens the menu of that tile: its actions go to its own image', () => {
    hold(imageOf(0), 600)

    replyFromTheMenu()
    expect(perMessage.get('$i1')?.onReply).toHaveBeenCalledTimes(1)
    expect(perMessage.get('$i2')?.onReply).not.toHaveBeenCalled()
    expect(perMessage.get('$i3')?.onReply).not.toHaveBeenCalled()
  })

  it('on the second tile, opens the menu of the second image', () => {
    hold(imageOf(1), 600)

    replyFromTheMenu()
    expect(perMessage.get('$i2')?.onReply).toHaveBeenCalledTimes(1)
    expect(perMessage.get('$i1')?.onReply).not.toHaveBeenCalled()
    expect(perMessage.get('$i3')?.onReply).not.toHaveBeenCalled()
  })

  it('opens the menu where the finger is', () => {
    hold(imageOf(0), 600, { x: 120, y: 200 })

    const paper = openMenus()[0]?.closest('.MuiPopover-paper')
    expect(paper).toBeInstanceOf(HTMLElement)
    expect((paper as HTMLElement).style.top).toBe('200px')
    expect((paper as HTMLElement).style.left).toBe('120px')
  })

  it('a short tap on the image opens no menu', () => {
    hold(imageOf(0), 200)
    act(() => {
      jest.advanceTimersByTime(1000)
    })

    expect(openMenus()).toHaveLength(0)
  })

  it('a finger that moves on the image (a scroll) opens no menu', () => {
    const image = imageOf(0)
    pointer(image, 'pointerdown', { x: 120, y: 200 })
    pointer(image, 'pointermove', { x: 120, y: 240 })
    act(() => {
      jest.advanceTimersByTime(600)
    })

    expect(openMenus()).toHaveLength(0)
  })

  it('a mouse held down on the image opens no menu: the mouse has the right click', () => {
    hold(imageOf(0), 600, { x: 120, y: 200 }, 'mouse')

    expect(openMenus()).toHaveLength(0)
  })
})

/**
 * Whether a screen that cannot hover (a finger) matches the media
 * condition. Only the hover and pointer features are known; a condition
 * about anything else is not about touch and is left out (false).
 */
function matchesOnTouch(condition: string): boolean {
  const TOUCH: Record<string, boolean> = {
    'hover:hover': false,
    'hover:none': true,
    'pointer:fine': false,
    'pointer:coarse': true
  }
  const negated = /^\s*not\s+all\s+and\s+/.test(condition)
  const features = condition
    .replace(/^\s*(not\s+)?all\s+and\s+/, '')
    .split(/\s+and\s+/)
    .map(feature => feature.replace(/[()\s]/g, ''))
  if (!features.every(feature => feature in TOUCH)) return false
  const holds = features.every(feature => TOUCH[feature])
  return negated ? !holds : holds
}

/**
 * The declarations of `property` a touch screen applies to `element` at
 * rest, in the order of the page (jsdom reads no `@media`: the rules of the
 * conditions a touch screen matches are gathered here, the way
 * `e2e/tests/touch.ts` makes Chromium answer as a phone).
 */
function touchValuesOf(element: Element, property: string): string[] {
  const values: string[] = []
  const visit = (rules: CSSRuleList, applies: boolean): void => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSMediaRule) {
        visit(rule.cssRules, applies && matchesOnTouch(rule.conditionText))
      } else if (rule instanceof CSSStyleRule && applies) {
        const value = rule.style.getPropertyValue(property)
        if (value !== '' && element.matches(rule.selectorText))
          values.push(value)
      }
    }
  }
  for (const sheet of Array.from(document.styleSheets))
    visit(sheet.cssRules, true)
  return values
}

describe('ImageAlbum on a touch screen, at rest', () => {
  it('no tile shows its menu: it stays hidden and takes no tap', () => {
    const pills = screen
      .getAllByTestId('album-tile')
      .map(tile => tile.querySelector('.album-tile-menu'))
    expect(pills).toHaveLength(3)

    for (const pill of pills) {
      if (!pill) throw new Error('missing menu of a tile')
      // The last declaration wins
      expect(touchValuesOf(pill, 'opacity').at(-1)).toBe('0')
      expect(touchValuesOf(pill, 'pointer-events').at(-1)).toBe('none')
    }
  })
})
