/** @jest-environment jsdom */
// The quick reactions a tile of an album shows on hover stay within the album
// (Bob, 2026-11-09: on the left tile of a message on the left, the row ran out
// of the bubble and off the timeline). A tile of the left column lines the row
// up with its own left edge, so that it grows to the right over the album; a
// tile of the right column with its own right edge, so that it grows left.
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
  useI18n: () => ({
    // A reaction is named after its emoji, as in English; the other labels are their keys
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

/** An album of someone else (drawn on the left), of `count` images. */
function renderAlbum(count: number): void {
  stubMediaBrowser()
  const messages = Array.from({ length: count }, (_, index) =>
    anImage(index + 1)
  )
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: messages }
  })
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      actionsFor={() => actions()}
    />,
    repository
  )
}

const isSet = (value: string): boolean => value !== '' && value !== 'auto'

/** jsdom gives '' for a position the CSS leaves alone: static. */
const isStatic = (element: Element): boolean =>
  ['', 'static'].includes(getComputedStyle(element).position)

/**
 * Where the hover row of a tile is drawn, as the CSS of the page asks for it
 * (jsdom lays nothing out): the box it is placed against (its containing
 * block, the nearest ancestor that is not `position: static`), and the edges
 * of that box it holds on to.
 */
function placementOf(tile: HTMLElement): {
  placedAgainst: Element | null
  holdsLeft: boolean
  holdsRight: boolean
} {
  const row = within(tile).getByRole('toolbar', { name: 'chat.quickReactions' })
  // The floating box of the row: the first one taken out of the flow
  let floating: HTMLElement | null = row
  while (floating && isStatic(floating)) {
    floating = floating.parentElement
  }
  if (!floating || floating === tile) {
    return { placedAgainst: null, holdsLeft: false, holdsRight: false }
  }
  let block = floating.parentElement
  while (block && isStatic(block)) {
    block = block.parentElement
  }
  const style = getComputedStyle(floating)
  return {
    placedAgainst: block,
    holdsLeft: isSet(style.left),
    holdsRight: isSet(style.right)
  }
}

describe('ImageAlbum, the quick reactions of a tile stay within the album', () => {
  it('on a tile of the left column, the row lines up with the left edge of the tile', () => {
    renderAlbum(4)
    const tiles = screen.getAllByTestId('album-tile')

    for (const tile of [tiles[0], tiles[2]]) {
      if (!tile) throw new Error('missing tile')
      const placement = placementOf(tile)
      // Placed against the tile itself, never against the small box of its
      // Reply / « … » pill at its top right
      expect(placement.placedAgainst).toBe(tile)
      expect(placement.holdsLeft).toBe(true)
      // Grows to the right, over the album
      expect(placement.holdsRight).toBe(false)
    }
  })

  it('on a tile of the right column, the row lines up with the right edge of the tile', () => {
    renderAlbum(4)
    const tiles = screen.getAllByTestId('album-tile')

    for (const tile of [tiles[1], tiles[3]]) {
      if (!tile) throw new Error('missing tile')
      const placement = placementOf(tile)
      expect(placement.placedAgainst).toBe(tile)
      expect(placement.holdsRight).toBe(true)
      // Grows to the left, over the album
      expect(placement.holdsLeft).toBe(false)
    }
  })
})

// Found in a real browser after D622 (2026-11-09): the menu of a tile, hidden
// until hover, still took the pointer, and the row of the right tile, spread
// over the left one, caught a click meant for the row of the left tile (😮 of
// the left image sent 👎 to the right one). The image's name covered three
// reactions of the row. At 390 px the album of someone else ran 14 px out of
// its bubble.

/** The pill (Reply / « … ») and the quick reactions row of a tile, found
 * without their roles: a hidden box may well be out of the accessibility
 * tree. */
function menuOf(tile: HTMLElement): HTMLElement[] {
  const pill = tile.querySelector<HTMLElement>('.album-tile-menu')
  const row = tile.querySelector<HTMLElement>(
    '[data-testid="message-hover-reactions"]'
  )
  if (!pill || !row) throw new Error('missing menu of the tile')
  return [pill, row, ...Array.from(row.querySelectorAll('button'))]
}

/** Whether a click there reaches it, as the CSS asks (both inherited). */
const takesPointer = (element: Element): boolean => {
  const style = getComputedStyle(element)
  return style.pointerEvents !== 'none' && style.visibility !== 'hidden'
}

/** Not drawn transparent, by itself or by a box around it, up to the tile. */
function isShown(element: HTMLElement, tile: HTMLElement): boolean {
  for (let box: HTMLElement | null = element; box && box !== tile;) {
    if (getComputedStyle(box).opacity === '0') return false
    box = box.parentElement
  }
  return takesPointer(element)
}

function focusReplyOf(tile: HTMLElement): void {
  const reply = within(tile).getByRole('button', { name: 'chat.reply' })
  act(() => {
    reply.focus()
  })
}

describe('ImageAlbum, a tile whose menu is not shown takes no click on it', () => {
  it('at rest, the menu and the quick reactions of every tile take no pointer', () => {
    renderAlbum(2)

    for (const tile of screen.getAllByTestId('album-tile')) {
      for (const element of menuOf(tile)) {
        expect(takesPointer(element)).toBe(false)
      }
    }
  })

  it('keyboard focus in a tile shows its menu and row, which then take the pointer', () => {
    renderAlbum(2)
    const [left] = screen.getAllByTestId('album-tile')
    if (!left) throw new Error('missing tile')

    focusReplyOf(left)

    for (const element of menuOf(left)) {
      expect(isShown(element, left)).toBe(true)
    }
  })

  it('while a tile has focus, the hidden row of its neighbour still takes no pointer', () => {
    renderAlbum(2)
    const [left, right] = screen.getAllByTestId('album-tile')
    if (!left || !right) throw new Error('missing tile')

    focusReplyOf(left)

    for (const element of menuOf(right)) {
      expect(takesPointer(element)).toBe(false)
    }
  })

  it('a hidden quick reaction is still reached from the keyboard', () => {
    renderAlbum(2)
    const [left] = screen.getAllByTestId('album-tile')
    if (!left) throw new Error('missing tile')
    const [, row] = menuOf(left)
    if (!row) throw new Error('missing row')

    // Neither removed nor made invisible, which would take it out of the
    // order of Tab: only the pointer is kept off
    for (let box: HTMLElement | null = row; box && box !== left;) {
      const style = getComputedStyle(box)
      expect(style.display).not.toBe('none')
      expect(style.visibility).not.toBe('hidden')
      expect(box.closest('[inert], [aria-hidden="true"]')).toBeNull()
      box = box.parentElement
    }
    const first = within(row).getAllByRole('button')[0]
    if (!first) throw new Error('missing reaction')
    expect(first.tabIndex).toBe(0)
  })
})

describe('ImageAlbum, the name of an image never covers the quick reactions of its tile', () => {
  // The theme opens a tooltip after a second of hover
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('the tooltip of the image of a tile opens below it, the row being above the tile', () => {
    renderAlbum(2)
    const [left] = screen.getAllByTestId('album-tile')
    if (!left) throw new Error('missing tile')

    fireEvent.mouseOver(within(left).getByTestId('image-preview'))
    act(() => {
      jest.advanceTimersByTime(2000)
    })

    const tooltip = screen.getByRole('tooltip')
    expect(tooltip.textContent).toContain('chat.openImage')
    expect(tooltip.getAttribute('data-popper-placement')).toMatch(/^bottom/)
  })
})

/** The tracks of a `grid-template-columns`, `repeat()` spelt out. */
function tracksOf(template: string): string[] {
  const repeat = /^repeat\(\s*(\d+)\s*,\s*(.+)\)$/.exec(template.trim())
  const [, count, track] = repeat ?? []
  if (count && track) {
    return Array.from({ length: Number(count) }, () => track.trim())
  }
  return template.trim().split(/\s+(?![^(]*\))/)
}

const TILE = 158

/** A track that gives way down to nothing and grows to 158 px at most. */
function shrinksUpTo158(track: string, grid: Element): boolean {
  const minmax = /^minmax\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/.exec(track)
  if (!minmax?.[1] || !minmax[2]) return false
  if (parseFloat(minmax[1]) !== 0) return false
  const max = minmax[2]
  if (/^[\d.]+px$/.test(max)) return parseFloat(max) <= TILE
  // Shares of the width: the grid itself is then kept to two tiles and a gap
  if (/^[\d.]+fr$/.test(max)) {
    const width = getComputedStyle(grid).maxWidth
    return /^[\d.]+px$/.test(width) && parseFloat(width) <= TILE * 2 + 4
  }
  return false
}

describe('ImageAlbum, the album fits the width of its bubble', () => {
  it('two equal columns that shrink with the bubble, 158 px wide at most', () => {
    renderAlbum(2)
    const [left] = screen.getAllByTestId('album-tile')
    const grid = left?.parentElement
    if (!grid) throw new Error('missing grid')

    const tracks = tracksOf(getComputedStyle(grid).gridTemplateColumns)
    expect(tracks).toHaveLength(2)
    expect(tracks[0]).toBe(tracks[1])
    // A bare length (158px) keeps its width whatever the bubble has
    expect(tracks.map(track => shrinksUpTo158(track, grid))).toEqual([
      true,
      true
    ])
  })

  it('the image of a tile is square and follows the width of its column', () => {
    renderAlbum(2)

    for (const image of screen.getAllByTestId('image-preview')) {
      const style = getComputedStyle(image)
      expect(style.maxWidth).toBe('100%')
      const [width, height] = style.aspectRatio.split('/').map(Number)
      expect(width).toBe(height)
    }
  })
})

/** The z-index the CSS asks for `tile` under the pointer of a mouse: the
 * rules on `:hover` of the page (jsdom matches no `:hover`), those of a
 * screen that hovers included. Null when none asks for one. */
function hoveredZIndexOf(tile: HTMLElement): number | null {
  let found: number | null = null
  const visit = (rules: CSSRuleList): void => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSMediaRule) {
        if (/\(\s*hover\s*:\s*hover\s*\)/.test(rule.conditionText)) {
          visit(rule.cssRules)
        }
      } else if (
        rule instanceof CSSStyleRule &&
        rule.selectorText.includes(':hover') &&
        rule.style.getPropertyValue('z-index') !== ''
      ) {
        const atRest = rule.selectorText.replaceAll(':hover', '')
        if (tile.matches(atRest))
          found = Number(rule.style.getPropertyValue('z-index'))
      }
    }
  }
  for (const sheet of Array.from(document.styleSheets)) visit(sheet.cssRules)
  return found
}

/** The highest z-index drawn by a tile or anything in it. */
function highestZIndexIn(tile: HTMLElement): number {
  return Math.max(
    0,
    ...[tile, ...Array.from(tile.querySelectorAll('*'))]
      .map(element =>
        Number(getComputedStyle(element).getPropertyValue('z-index'))
      )
      .filter(Number.isFinite)
  )
}

describe('ImageAlbum, the hovered tile is drawn above the others', () => {
  // The row of a tile spreads over its neighbour: under the pointer, its own
  // tile must come first, even when the neighbour shows its menu to the
  // keyboard
  it('under a mouse, a hovered tile is asked above every element of its neighbour', () => {
    renderAlbum(2)
    const [left, right] = screen.getAllByTestId('album-tile')
    if (!left || !right) throw new Error('missing tile')
    // The neighbour shows its menu to the keyboard
    focusReplyOf(right)

    const hovered = hoveredZIndexOf(left)
    expect(hovered).not.toBeNull()
    expect(getComputedStyle(left).position).not.toBe('static')
    expect(hovered).toBeGreaterThan(highestZIndexIn(right))
  })
})

// The caption of an album is the body of its last image (D89): the reactions
// of that image go under the bubble, with the text they answer, and a right
// click on the caption reacts to that image (a user right-clicked the caption,
// picked 👍 and saw the thumb land on the image, not under the text).
describe('ImageAlbum, the reactions of the captioned image', () => {
  const CAPTION = 'Our holiday by the sea'
  const thumb: Message['reactions'] = [
    {
      key: '👍',
      count: 1,
      ownReactionId: null,
      senders: [{ name: 'Bob', avatarUrl: null }]
    }
  ]
  const heart: Message['reactions'] = [
    {
      key: '💜',
      count: 2,
      ownReactionId: null,
      senders: [
        { name: 'Bob', avatarUrl: null },
        { name: 'Cleo', avatarUrl: null }
      ]
    }
  ]

  /** Two images; the last carries `caption` and `lastReactions`. */
  function renderCaptioned(
    caption: string,
    lastReactions: Message['reactions']
  ): Map<string, MessageActions> {
    stubMediaBrowser()
    const messages = [
      { ...anImage(1), reactions: heart },
      { ...anImage(2), text: caption, reactions: lastReactions }
    ]
    const byId = new Map<string, MessageActions>()
    const repository = new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
    renderInChatApp(
      <ImageAlbum
        roomId={ROOM}
        messages={messages}
        isFirstOfGroup
        isLastOfGroup
        actionsFor={message => {
          // One set per image, whatever the number of renders
          const own = byId.get(message.id) ?? actions()
          byId.set(message.id, own)
          return own
        }}
      />,
      repository
    )
    return byId
  }

  const chipsIn = (box: HTMLElement): HTMLElement[] =>
    within(box).queryAllByRole('button', { name: 'chat.reaction' })

  /** The chips of the album that sit on no tile: under the bubble. */
  const chipsUnderBubble = (): HTMLElement[] =>
    chipsIn(screen.getByTestId('image-album')).filter(
      chip => !chip.closest('[data-testid="album-tile"]')
    )

  it('with a caption, the reactions of the last image show under the bubble, not on its tile', () => {
    renderCaptioned(CAPTION, thumb)
    const [, lastTile] = screen.getAllByTestId('album-tile')
    if (!lastTile) throw new Error('missing tile')

    expect(chipsIn(lastTile)).toHaveLength(0)
    expect(chipsUnderBubble()).toHaveLength(1)
  })

  it('with a caption, the other tiles keep their own chips', () => {
    renderCaptioned(CAPTION, thumb)
    const [firstTile] = screen.getAllByTestId('album-tile')
    if (!firstTile) throw new Error('missing tile')

    expect(chipsIn(firstTile)).toHaveLength(1)
    // Under the bubble: the last image's alone, not the first one's
    expect(chipsUnderBubble()).toHaveLength(1)
  })

  it('without a caption, the reactions of the last image stay on its tile', () => {
    renderCaptioned('', thumb)
    const [, lastTile] = screen.getAllByTestId('album-tile')
    if (!lastTile) throw new Error('missing tile')

    expect(chipsIn(lastTile)).toHaveLength(1)
    expect(chipsUnderBubble()).toHaveLength(0)
  })

  it('a right click on the caption opens the menu of the last image, where 👍 reacts to it', () => {
    const byId = renderCaptioned(CAPTION, [])
    const caption = screen.getByText(CAPTION)

    fireEvent.mouseDown(caption, { button: 2, buttons: 2 })
    fireEvent.contextMenu(caption, { button: 2, clientX: 120, clientY: 200 })

    expect(screen.getByRole('menu', { name: 'chat.actions' })).toBeTruthy()
    // The row of quick reactions heads the menu
    const row = screen.getByRole('toolbar', { name: 'chat.actions' })
    fireEvent.click(within(row).getByRole('button', { name: 'React with 👍' }))
    expect(byId.get('$i2')?.onReact).toHaveBeenCalledWith('👍')
    expect(byId.get('$i1')?.onReact).not.toHaveBeenCalled()
  })
})
