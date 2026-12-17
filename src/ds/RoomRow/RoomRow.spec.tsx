/** @jest-environment jsdom */
// Clément, 2026-11-06: « remet le badge rouge de notif à droite des tiles, on
// les voit mal à la place des icons de type de room. Quand le badge est
// présent l'heure n'est pas affichée, et le badge est centré verticalement
// dans la tile. » The unread count at the right end of the row, centred on
// it, the time hidden while it shows; the kind stays on the avatar.
import { cleanup, screen, type RenderResult } from '@testing-library/react'
import { type ReactElement } from 'react'

import {
  BLUE,
  GREY,
  ON_BLUE,
  ON_RED,
  RED,
  drawnPills,
  hasPageRing
} from '@/test/badge'
import { px } from '@/test/cssPx'
import { isolatesText } from '@/test/isolatesText'
import { transitionsOf } from '@/test/motion'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { Icon, Lightbulb } from '@linagora/twake-icons'

import { GroupsFilled, PublicFilled, WorkspacesFilled } from '../icons'
import { EASE_OUT } from '../motion'
import { RoomRow, type RoomRowProps } from './RoomRow'

const TIME = '10:34'

const rowOf = (props: Partial<RoomRowProps> = {}): ReactElement => (
  <ul>
    <RoomRow
      name="Design team"
      avatar={<span data-testid="picture" />}
      unreadCount={0}
      hasMention={false}
      isSelected={false}
      onOpen={() => undefined}
      unreadLabel="3 unread messages"
      {...props}
    />
  </ul>
)

const renderRow = (props: Partial<RoomRowProps> = {}): RenderResult =>
  renderWithTheme(rowOf(props))

/** The avatar of the row: the box that holds its picture. */
const avatarArea = (): HTMLElement => {
  const area = screen.getByTestId('picture').parentElement
  if (!area) throw new Error('the picture has no avatar box')
  return area
}

/** The row itself: what a press opens. */
const theRow = (): HTMLElement => {
  const row = screen
    .getByTestId('picture')
    .closest<HTMLElement>('.MuiListItemButton-root')
  if (!row) throw new Error('the picture is in no row')
  return row
}

/** Shown: in the page, and neither it nor what holds it hidden. */
const isShown = (element: HTMLElement | null): boolean => {
  for (let at = element; at; at = at.parentElement) {
    const style = getComputedStyle(at)
    if (style.display === 'none' || style.visibility === 'hidden') return false
  }
  return Boolean(element)
}

/** The badge sits at the end of the row, off the avatar and off the text. */
const expectAtRight = (badge: HTMLElement): void => {
  expect(avatarArea().contains(badge)).toBe(false)
  expect(badge.closest('[data-row-text]')).toBeNull()
  // After the name and the last message, in the order of the row
  const text = theRow().querySelector('[data-row-text]')
  if (!text) throw new Error('the row has no text column')
  expect(
    text.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
}

/** The kind of the room, on the corner of its avatar. */
const expectKindOnAvatar = (kind: string): void => {
  const badge = screen.getByTestId('room-kind-badge')
  expect(badge.dataset.kind).toBe(kind)
  expect(avatarArea().contains(badge)).toBe(true)
}

describe('RoomRow, the unread count at the right end of the row', () => {
  it('an unread channel shows its count at the end of the row, its kind still on its avatar', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 3,
      sender: 'Bob',
      preview: 'Hello',
      time: TIME
    })

    const badge = screen.getByRole('img', { name: '3 unread messages' })
    expect(badge.dataset.testid).toBe('unread-badge')
    expect(badge.textContent).toBe('3')
    expectAtRight(badge)
    expectKindOnAvatar('channel')
  })

  // #1110: the digit sat off-centre in its badge, the row's line-height
  // making the line box taller than the digit.
  it('the unread count is centred in its badge', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 3,
      sender: 'Bob',
      preview: 'Hello',
      time: TIME
    })

    const style = getComputedStyle(
      screen.getByRole('img', { name: '3 unread messages' })
    )
    expect(style.display).toBe('inline-flex')
    expect(style.alignItems).toBe('center')
    expect(style.justifyContent).toBe('center')
    expect(style.lineHeight).toBe('1')
  })

  it('an unread row does not show its time while the badge is there', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 3,
      sender: 'Bob',
      preview: 'Hello',
      time: TIME
    })

    expect(isShown(screen.queryByTestId('room-time'))).toBe(false)
    expect(isShown(screen.queryByText(TIME))).toBe(false)
  })

  it('once read, the time comes back and the count goes', () => {
    const { rerender } = renderRow({
      kind: 'channel',
      unreadCount: 3,
      sender: 'Bob',
      preview: 'Hello',
      time: TIME
    })

    rerender(
      themed(
        rowOf({
          kind: 'channel',
          unreadCount: 0,
          sender: 'Bob',
          preview: 'Hello',
          time: TIME
        })
      )
    )

    expect(isShown(screen.getByTestId('room-time'))).toBe(true)
    expect(screen.getByTestId('room-time').textContent).toBe(TIME)
    expect(screen.queryByTestId('unread-badge')).toBeNull()
    expectKindOnAvatar('channel')
  })

  // jsdom draws nothing: the pixels of the centring are the e2e's
  // (room-list-figma.e2e.ts). Here, how the row lays it out: the badge is an
  // item of the row itself, centred across it, not of the name line nor of
  // the line of the last message
  it('the badge is centred on the whole height of the row, not on one of its lines', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 3,
      sender: 'Bob',
      preview: 'Hello',
      time: TIME
    })

    const badge = screen.getByRole('img', { name: '3 unread messages' })
    const row = theRow()
    let item: HTMLElement = badge
    while (item.parentElement && item.parentElement !== row) {
      item = item.parentElement
    }
    // Its own item of the row button (the e2e find it in « room-row »):
    // neither the avatar nor the column of the name and its lines
    expect(item.parentElement).toBe(row)
    expect(item).not.toBe(avatarArea())
    expect(item.hasAttribute('data-row-text')).toBe(false)
    expect(getComputedStyle(row).alignItems).toBe('center')
    expect(['', 'auto', 'center']).toContain(getComputedStyle(item).alignSelf)
  })

  it('a row with nothing under its name shows its count at the end of the row too', () => {
    renderRow({ kind: 'space', unreadCount: 3, time: TIME })

    expectAtRight(screen.getByRole('img', { name: '3 unread messages' }))
    expectKindOnAvatar('space')
    expect(isShown(screen.queryByTestId('room-time'))).toBe(false)
  })

  // Clément, 2026-11-06: « quand on est tag on a @ ET 1, si on est tag je
  // veux juste @ »
  it.each([1, 5])(
    'a mention shows « @ » alone at the end of the row, without its count (%i unread)',
    unreadCount => {
      renderRow({
        kind: 'channel',
        unreadCount,
        hasMention: true,
        unreadLabel: 'You were mentioned',
        sender: 'Bob',
        preview: 'Hi'
      })

      const badge = screen.getByRole('img', { name: 'You were mentioned' })
      expect(badge.textContent).toBe('@')
      expectAtRight(badge)
      expectKindOnAvatar('channel')
    }
  )

  it('a mention with nothing else unread shows « @ » alone too, and no time', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 0,
      hasMention: true,
      unreadLabel: 'You were mentioned',
      time: TIME
    })

    const badge = screen.getByRole('img', { name: 'You were mentioned' })
    expect(badge.textContent).toBe('@')
    expectAtRight(badge)
    expect(isShown(screen.queryByTestId('room-time'))).toBe(false)
  })

  it('more than 99 unread messages show « 99+ »', () => {
    renderRow({ unreadCount: 150, unreadLabel: '150 unread messages' })

    expect(
      screen.getByRole('img', { name: '150 unread messages' }).textContent
    ).toBe('99+')
  })

  it('99 unread messages show « 99 », the cap starts above', () => {
    renderRow({ unreadCount: 99, unreadLabel: '99 unread messages' })

    expect(
      screen.getByRole('img', { name: '99 unread messages' }).textContent
    ).toBe('99')
  })

  it('a row without a kind (the assistant) shows its count at the end of the row', () => {
    renderRow({
      unreadCount: 1,
      unreadLabel: '1 unread message',
      preview: 'Hi'
    })

    expectAtRight(screen.getByRole('img', { name: '1 unread message' }))
    expect(screen.queryByTestId('room-kind-badge')).toBeNull()
  })

  it('an unread row hides the ticks of the last message of the user', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 1,
      unreadLabel: '1 unread message',
      sender: 'You',
      preview: 'Done',
      tick: { isRead: true, label: 'Read' }
    })

    expect(screen.queryByRole('img', { name: 'Read' })).toBeNull()
  })

  it('a read room keeps its kind on its avatar, its time and its ticks, no count', () => {
    renderRow({
      kind: 'channel',
      sender: 'You',
      preview: 'Done',
      time: TIME,
      tick: { isRead: true, label: 'Read' }
    })

    expectKindOnAvatar('channel')
    expect(isShown(screen.getByTestId('room-time'))).toBe(true)
    expect(screen.queryByTestId('unread-badge')).toBeNull()
    expect(screen.getByRole('img', { name: 'Read' })).toBeTruthy()
  })

  // The menu of the row shows at its right end, where the badge is: the
  // badge gives way, as the time and the ticks do
  it('the badge gives way to the open menu of the row', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 3,
      sender: 'Bob',
      preview: 'Hello',
      menu: <button type="button" aria-label="More" data-open="true" />
    })

    // By its test id: a hidden element has no accessible name, so a query
    // by role would skip the very badge this case checks
    const badge = screen.getByTestId('unread-badge')
    expect(badge.getAttribute('aria-label')).toBe('3 unread messages')
    expect(isShown(badge)).toBe(false)
  })

  it('the badge shows while the menu of the row is closed', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 3,
      sender: 'Bob',
      preview: 'Hello',
      menu: <button type="button" aria-label="More" />
    })

    expect(
      isShown(screen.getByRole('img', { name: '3 unread messages' }))
    ).toBe(true)
  })
})

/** The drawn size of the kind badge and of its glyph, in px. */
const kindBadgeSize = (): { badge: string; glyph: string | null } => {
  const badge = screen.getByTestId('room-kind-badge')
  const style = getComputedStyle(badge)
  return {
    badge: `${style.width} x ${style.height}`,
    glyph: badge.querySelector('svg')?.getAttribute('width') ?? null
  }
}

// The kind as in the Figma list: 20 px on the avatar of 48 px, its glyph
// 14 px (Clément, 2026-10-20, Swann V3); 16 px with a 12 px glyph in compact;
// 14 px with a 9 px glyph on the smaller avatar of a room of a space (D191)
describe('RoomRow, the size of the kind badge', () => {
  it('20 px with a 14 px glyph on the avatar of 48 px', () => {
    renderRow({ kind: 'channel' })

    expect(kindBadgeSize()).toEqual({ badge: '20px x 20px', glyph: '14' })
  })

  it('16 px with a 12 px glyph in the compact view', () => {
    renderRow({ kind: 'channel', isDense: true })

    expect(kindBadgeSize()).toEqual({ badge: '16px x 16px', glyph: '12' })
  })

  it('14 px with a 9 px glyph on a room under a space', () => {
    renderRow({ kind: 'channel', depth: 1 })

    expect(kindBadgeSize()).toEqual({ badge: '14px x 14px', glyph: '9' })
  })
})

// Clément, 2026-11-09 (after a preview; reverses the « all blue » of D615 for
// alerts): a colour says what the badge means. Blue for an unread count, red
// for a mention (it targets the user), grey for a muted room, even with a
// mention (D187). No ring of the page on a room row (D601): the ring is for a
// badge that sits on an icon.
describe('RoomRow, the colour of the unread badge says what it means', () => {
  it('an unread count is white on blue', () => {
    renderRow({ kind: 'channel', unreadCount: 3 })

    expect(
      drawnPills(screen.getByRole('img', { name: '3 unread messages' }))
    ).toEqual([{ text: '3', background: BLUE, color: ON_BLUE }])
  })

  it('a mention is « @ » on red, its text in the contrast colour of red', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 2,
      hasMention: true,
      unreadLabel: 'You were mentioned'
    })

    expect(
      drawnPills(screen.getByRole('img', { name: 'You were mentioned' }))
    ).toEqual([{ text: '@', background: RED, color: ON_RED }])
  })

  it('a folded space with a mention shows « @ » on red', () => {
    renderRow({
      name: 'Engineering',
      kind: 'space',
      unreadCount: 4,
      hasMention: true,
      unreadLabel: 'You were mentioned',
      expander: {
        isOpen: false,
        label: 'Show the rooms of Engineering',
        onToggle: () => undefined
      }
    })

    expect(
      drawnPills(screen.getByRole('img', { name: 'You were mentioned' }))
    ).toEqual([{ text: '@', background: RED, color: ON_RED }])
  })

  it('a muted room with a mention shows « @ » in grey, not red (D187)', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 2,
      hasMention: true,
      unreadLabel: 'You were mentioned',
      mutedLabel: 'Muted'
    })

    const pills = drawnPills(
      screen.getByRole('img', { name: 'You were mentioned' })
    )
    expect(pills.map(pill => [pill.text, pill.background])).toEqual([
      ['@', GREY]
    ])
  })

  it('the badge of a row has no ring of the page around it (D601)', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 2,
      hasMention: true,
      unreadLabel: 'You were mentioned'
    })

    expect(
      hasPageRing(screen.getByRole('img', { name: 'You were mentioned' }))
    ).toBe(false)
  })

  it('a muted room keeps its count in grey, not blue (D187)', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 2,
      unreadLabel: '2 unread messages',
      mutedLabel: 'Muted'
    })

    const pills = drawnPills(
      screen.getByRole('img', { name: '2 unread messages' })
    )
    expect(pills).toHaveLength(1)
    expect(pills[0]?.background).toBe(GREY)
  })
})

// Clément, 2026-11-09: « Mark as unread » on a room with nothing really
// unread shows a dot, no number. The row is told by `isMarkedUnread`; its
// name comes, as the badge's, from `unreadLabel` (« Marked as unread »)
describe('RoomRow, a room marked unread shows a dot', () => {
  const MARKED = 'Marked as unread'
  const marked = (props: Partial<RoomRowProps> = {}): RenderResult =>
    renderRow({
      kind: 'channel',
      isMarkedUnread: true,
      unreadCount: 0,
      unreadLabel: MARKED,
      sender: 'You',
      preview: 'Done',
      time: TIME,
      tick: { isRead: true, label: 'Read' },
      ...props
    })

  it('a room marked unread with nothing new shows a named dot, no number', () => {
    marked()

    const dot = screen.getByRole('img', { name: MARKED })
    expect(dot.dataset.testid).toBe('unread-dot')
    expect(dot.textContent).toBe('')
    expect(screen.queryByTestId('unread-badge')).toBeNull()
    expectAtRight(dot)
  })

  it('the time and the ticks hide while the dot shows, as for the badge', () => {
    marked()

    expect(isShown(screen.queryByTestId('room-time'))).toBe(false)
    expect(screen.queryByRole('img', { name: 'Read' })).toBeNull()
  })

  it('the dot is blue', () => {
    marked()

    expect(
      getComputedStyle(screen.getByTestId('unread-dot')).backgroundColor
    ).toBe(BLUE)
  })

  it('a muted room marked unread shows a grey dot (D187)', () => {
    marked({ mutedLabel: 'Muted' })

    expect(
      getComputedStyle(screen.getByTestId('unread-dot')).backgroundColor
    ).toBe(GREY)
  })

  it('a room marked unread with messages unread shows their count, no dot', () => {
    marked({ unreadCount: 3, unreadLabel: '3 unread messages' })

    expect(
      screen.getByRole('img', { name: '3 unread messages' }).textContent
    ).toBe('3')
    expect(screen.queryByTestId('unread-dot')).toBeNull()
  })

  it('the dot gives way to the open menu of the row, as the badge does', () => {
    marked({
      menu: <button type="button" aria-label="More" data-open="true" />
    })

    expect(isShown(screen.getByTestId('unread-dot'))).toBe(false)
  })

  it('once read, the dot goes and the time comes back', () => {
    const { rerender } = marked()

    rerender(
      themed(
        rowOf({
          kind: 'channel',
          isMarkedUnread: false,
          unreadCount: 0,
          time: TIME
        })
      )
    )

    expect(screen.queryByTestId('unread-dot')).toBeNull()
    expect(isShown(screen.getByTestId('room-time'))).toBe(true)
  })
})

/** The row as the user points at it: the button that opens the room. */
const rowButton = (): HTMLElement =>
  screen.getByRole('button', { name: /Design team/ })

/**
 * A length as the browser would draw it, in px. jsdom keeps the spacing of
 * the theme as `var(--twake-spacing)` (or `calc(n * var(…))`) without
 * resolving it: the variable is read where the theme sets it, on the root.
 * Anything else throws rather than guess.
 */
const toPx = (value: string): number => {
  if (value === '' || value === '0') return 0
  const unit = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(
      '--twake-spacing'
    )
  )
  const resolved = value.replaceAll('var(--twake-spacing)', `${String(unit)}px`)
  const px = /^(-?[\d.]+)px$/.exec(resolved)
  if (px) return Number(px[1])
  const product = /^calc\((-?[\d.]+) \* (-?[\d.]+)px\)$/.exec(resolved)
  if (product) return Number(product[1]) * Number(product[2])
  throw new Error(`cannot read the length « ${value} »`)
}

/** The horizontal margin and padding of the row, in px, as drawn. */
const horizontalBox = (
  element: HTMLElement
): { ml: number; mr: number; pl: number; pr: number } => {
  const style = getComputedStyle(element)
  return {
    ml: toPx(style.marginLeft),
    mr: toPx(style.marginRight),
    pl: toPx(style.paddingLeft),
    pr: toPx(style.paddingRight)
  }
}

// Clément, 2026-11-06: the gap of 8 px on each side is padding inside the
// row, so its avatar, name, time and chevron stay put. Reversed on 2026-11-19
// (WhatsApp pill): the grey no longer reaches the edges of the list, the item
// keeps 8 px on each side; the button still has no margin of its own.
describe('RoomRow, its background fills the item, 8 px in from the list edges', () => {
  it('a selected row has no margin on its sides: its grey fills the item, which keeps 8 px each side', () => {
    renderRow({ isSelected: true })

    const box = horizontalBox(rowButton())
    expect([box.ml, box.mr]).toEqual([0, 0])
    // Nor does the item of the list around it hold the grey back
    const item = rowButton().closest('li')
    if (!item) throw new Error('the row is not an item of its list')
    const around = horizontalBox(item)
    expect([around.ml, around.mr, around.pl, around.pr]).toEqual([0, 0, 8, 8])
  })

  it('the content of a row keeps its 16 px from both edges, as padding', () => {
    renderRow({ isSelected: true })

    const box = horizontalBox(rowButton())
    expect([box.pl, box.pr]).toEqual([16, 16])
  })

  it('a room of a space keeps its indent, 24 px more on the left', () => {
    renderRow({ depth: 1 })

    const box = horizontalBox(rowButton())
    expect(box.ml).toBe(0)
    expect(box.pl).toBe(40)
  })

  it('a space with its chevron keeps room for it on the right, edge to edge', () => {
    renderRow({
      kind: 'space',
      expander: {
        isOpen: true,
        label: 'Hide the rooms',
        onToggle: () => undefined
      }
    })

    const box = horizontalBox(rowButton())
    expect([box.ml, box.mr]).toEqual([0, 0])
    expect(box.pr).toBe(48)
  })
})

const NAME = 'Weekly sync'
const SENDER = 'René CORDIER'

/** The size the text is drawn at: the first one set up its ancestors, in px. */
function fontPx(element: Element | null): number {
  for (let at = element; at; at = at.parentElement) {
    const size = getComputedStyle(at).fontSize
    if (size.endsWith('rem')) return parseFloat(size) * 16
    if (size.endsWith('px')) return parseFloat(size)
  }
  return Number.NaN
}

/** The size of the name and of the last message line, in one view. */
function sizes(isDense: boolean): { name: number; preview: number } {
  renderWithTheme(
    <RoomRow
      name={NAME}
      isDense={isDense}
      sender={SENDER}
      preview="is there a recording of the meeting?"
      unreadCount={0}
      hasMention={false}
      isSelected={false}
      onOpen={() => undefined}
      unreadLabel="No unread messages"
    />
  )
  const result = {
    name: fontPx(screen.getByText(NAME)),
    preview: fontPx(screen.getByText(new RegExp(SENDER)))
  }
  cleanup()
  return result
}

describe('RoomRow', () => {
  // Clément, 2026-11-06: the line under the name is drawn at 13 px in the
  // comfortable view, 2 px less in the compact one (D589); the name stays 14 px.
  it('draws the last message at 13 px in the comfortable view and 11 px in the compact one, the name at 14 px', () => {
    const comfortable = sizes(false)
    const compact = sizes(true)
    expect(comfortable.preview).toBe(13)
    expect(compact.preview).toBe(11)
    expect(comfortable.name).toBe(14)
  })
})

/** What the kind badge paints under its glyph: its colour and any layer. */
const badgeFill = (): string => {
  const style = getComputedStyle(screen.getByTestId('room-kind-badge'))
  return `${style.backgroundColor} ${style.backgroundImage}`.trim()
}

/** The fill of the kind badge on a read channel row, then unmounted. */
const kindBadgeFill = (isSelected: boolean): string => {
  renderRow({ kind: 'channel', isSelected })
  const fill = badgeFill()
  cleanup()
  return fill
}

// Clément, 2026-11-06: the kind badge as in Figma, its fill the colour of
// the background around it, with no border.
describe('RoomRow, the kind badge is flat', () => {
  it('the kind badge on the avatar draws no ring or border', () => {
    renderRow({ kind: 'channel' })

    const style = getComputedStyle(screen.getByTestId('room-kind-badge'))
    expect(['', 'none']).toContain(style.boxShadow)
    expect(['', '0', '0px']).toContain(style.borderWidth)
    expect(['', 'none']).toContain(style.borderStyle)
  })

  it('on a selected row the kind badge takes the grey of the row, not the page colour of a row at rest', () => {
    expect(kindBadgeFill(true)).not.toBe(kindBadgeFill(false))
  })
})

// The chevron of a space turns with the rooms that unfold under it: the same
// 200 ms and the same curve as their Collapse (D34; Emil skills audit, D633)
describe('RoomRow, the chevron of a space', () => {
  it('turns in 200 ms, on the curve of the rooms that unfold', () => {
    renderRow({
      kind: 'space',
      expander: {
        isOpen: false,
        label: 'Show the rooms',
        onToggle: () => undefined
      }
    })

    const chevron = screen
      .getByRole('button', { name: 'Show the rooms' })
      .querySelector('svg')
    const turn = chevron
      ? transitionsOf(chevron).find(({ property }) => property === 'transform')
      : undefined
    expect(turn).toMatchObject({ ms: 200, easing: EASE_OUT })
  })
})

// Emil skills audit (break-ui, report E #5), asked by Clément, 2026-11-09:
// a name in Arabic cut by the ellipsis loses its end, never its start, and
// the « : » after the author stays after it (D632).
describe('RoomRow, names written right to left', () => {
  const ARABIC_ROOM = 'نور الهدى عبد الرحمن — فريق المبيعات الإقليمي'
  const ARABIC_AUTHOR = 'نور الهدى'

  it('a room named in Arabic takes its direction from its name', () => {
    renderRow({ name: ARABIC_ROOM })

    expect(screen.getByTestId('room-name').textContent).toBe(ARABIC_ROOM)
    expect(isolatesText(ARABIC_ROOM)).toBe(true)
  })

  it('the author of the last message is set apart from the « : » that follows', () => {
    renderRow({ sender: ARABIC_AUTHOR, preview: 'مرحبا', time: TIME })

    expect(isolatesText(ARABIC_AUTHOR)).toBe(true)
  })
})

// Bob, 2026-11-09: a folded space with unread rooms under it shows their
// count right beside its chevron, one group « [25] ⌄ », the count first (the
// look of the room badges, D615). Open, its rooms show their own: nothing
// beside the chevron.
describe('RoomRow, the count of a folded space beside its chevron', () => {
  const SPACE_LABEL = 'Show the rooms of Engineering'

  const renderSpace = (props: Partial<RoomRowProps>): RenderResult =>
    renderRow({
      name: 'Engineering',
      kind: 'space',
      unreadLabel: '25 unread messages',
      expander: {
        isOpen: false,
        label: SPACE_LABEL,
        onToggle: () => undefined
      },
      ...props
    })

  /** The row of the space: the button that opens it. */
  const spaceButton = (): HTMLElement =>
    screen.getByRole('button', { name: /^Engineering/ })

  /** The smallest box that holds both: the badge and the chevron. */
  const groupOf = (badge: HTMLElement, chevron: HTMLElement): HTMLElement => {
    let at = badge.parentElement
    while (at && !at.contains(chevron)) at = at.parentElement
    if (!at) throw new Error('the badge and the chevron share no box')
    return at
  }

  /** The badge and the chevron make one group, the badge first. */
  const expectBesideChevron = (badge: HTMLElement): void => {
    const chevron = screen.getByRole('button', { name: SPACE_LABEL })
    const group = groupOf(badge, chevron)
    // Nothing of the row but them: neither its name nor its last message
    expect(group.querySelector('[data-row-text]')).toBeNull()
    expect(group.textContent).not.toContain('Engineering')
    expect(
      badge.compareDocumentPosition(chevron) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  }

  it('a folded space with unread rooms shows their count right beside its chevron, count first', () => {
    renderSpace({ unreadCount: 25 })

    const badge = screen.getByRole('img', { name: '25 unread messages' })
    expect(badge.textContent).toBe('25')
    expectBesideChevron(badge)
  })

  it('a folded space where someone named the user shows « @ » beside its chevron', () => {
    renderSpace({ unreadCount: 25, hasMention: true })

    const badge = screen.getByRole('img', { name: '25 unread messages' })
    expect(badge.textContent).toBe('@')
    expectBesideChevron(badge)
  })

  it('a folded space whose rooms are only marked unread shows the dot beside its chevron', () => {
    renderSpace({
      unreadCount: 0,
      isMarkedUnread: true,
      unreadLabel: 'Marked as unread'
    })

    expectBesideChevron(screen.getByRole('img', { name: 'Marked as unread' }))
  })

  it('a folded space with its count keeps 72 px on the right of its text, room for « 99+ » and the chevron', () => {
    renderSpace({ unreadCount: 120 })

    expect(horizontalBox(spaceButton()).pr).toBe(72)
  })

  it('an open space shows no count beside its chevron', () => {
    renderSpace({
      unreadCount: 0,
      unreadLabel: 'No unread messages',
      expander: {
        isOpen: true,
        label: 'Hide the rooms of Engineering',
        onToggle: () => undefined
      }
    })

    expect(screen.queryByRole('img', { name: /unread/i })).toBeNull()
  })
})

// Clément, 2026-11-13: in the airy list the unread badge is a little larger
// (20 px, text 12 px; the « marked unread » dot 10 px); in compact, and in
// every other place that shows one, it keeps 16 px / 10 px / 8 px.
describe('RoomRow, the size of the unread badge follows the density', () => {
  const sizeOf = (testId: string): { height: number; fontSize: number } => {
    const { height, fontSize } = getComputedStyle(screen.getByTestId(testId))
    return { height: px(height), fontSize: px(fontSize) }
  }

  it('an airy row draws its count 20 px high, its text at 12 px', () => {
    renderRow({ unreadCount: 3 })
    expect(sizeOf('unread-badge')).toEqual({ height: 20, fontSize: 12 })
  })

  it('a compact row keeps its count 16 px high, its text at 10 px', () => {
    renderRow({ unreadCount: 3, isDense: true })
    expect(sizeOf('unread-badge')).toEqual({ height: 16, fontSize: 10 })
  })

  it('an airy row draws the marked-unread dot at 10 px', () => {
    renderRow({ isMarkedUnread: true, unreadLabel: 'Marked as unread' })
    const dot = getComputedStyle(screen.getByTestId('unread-dot'))
    expect([px(dot.width), px(dot.height)]).toEqual([10, 10])
  })

  it('a compact row keeps the marked-unread dot at 8 px', () => {
    renderRow({
      isMarkedUnread: true,
      isDense: true,
      unreadLabel: 'Marked as unread'
    })
    const dot = getComputedStyle(screen.getByTestId('unread-dot'))
    expect([px(dot.width), px(dot.height)]).toEqual([8, 8])
  })
})

describe('RoomRow kind badge icons are filled', () => {
  // Feedback 2026-11-19: the type icons of the room list are solid, not
  // outlined. The badge draws the filled path of ds/icons.
  const pathOf = (root: ParentNode): string | null | undefined =>
    root.querySelector('svg path')?.getAttribute('d')

  it.each([
    ['space', WorkspacesFilled],
    ['channel', GroupsFilled],
    ['public', PublicFilled]
  ] as const)('a %s draws its filled icon', (kind, Filled) => {
    renderRow({ kind })
    const expected = pathOf(renderWithTheme(<Filled />).container)

    expect(expected).toBeTruthy()
    expect(pathOf(screen.getByTestId('room-kind-badge'))).toBe(expected)
  })
})

describe('RoomRow, the badge of a forum', () => {
  // Clément, 2026-12-17: a forum wore the badge of a group. It draws the
  // lightbulb, the icon of the forum on the Create page.
  it('draws the lightbulb, not the icon of a group', () => {
    renderRow({ kind: 'forum' as RoomRowProps['kind'] })
    const drawn = screen
      .getByTestId('room-kind-badge')
      .querySelector('svg path')
      ?.getAttribute('d')
    const lightbulb = renderWithTheme(<Icon icon={Lightbulb} />)
      .container.querySelector('svg path')
      ?.getAttribute('d')
    const group = renderWithTheme(<GroupsFilled />)
      .container.querySelector('svg path')
      ?.getAttribute('d')

    expect(drawn).toBeTruthy()
    expect(drawn).not.toBe(group)
    expect(drawn).toBe(lightbulb)
  })

  it('is marked as a forum on the avatar', () => {
    renderRow({ kind: 'forum' as RoomRowProps['kind'] })

    expectKindOnAvatar('forum')
  })
})

// Clément, 2026-11-28: a draft in the list reads « Draft: half written »,
// its label in the red of errors (weight 500), the text after it upright and
// grey, still one line cut by an ellipsis. Typing and the space of a
// favourite stay in grey italics.
describe('RoomRow, a draft in place of the last message', () => {
  /** A style as drawn: the first value set on the element or its ancestors. */
  const drawn = (
    element: Element,
    property: 'color' | 'fontStyle' | 'fontWeight'
  ): string => {
    for (let at: Element | null = element; at; at = at.parentElement) {
      const value = getComputedStyle(at)[property]
      if (value && value !== 'inherit') return value
    }
    return ''
  }

  /** The line under the name that holds both the label and the text. */
  const lineOf = (label: HTMLElement, text: HTMLElement): HTMLElement => {
    let line: HTMLElement | null = label
    while (line && !line.contains(text)) line = line.parentElement
    if (!line) throw new Error('the label and the text share no line')
    return line
  }

  const renderDraft = (): void => {
    renderRow({
      sender: 'Bob',
      preview: 'the last message',
      draft: { label: 'Draft:', text: 'half written' }
    })
  }

  it('a draft shows its label in the red of errors, weight 500', () => {
    renderDraft()
    const label = screen.getByText('Draft:')

    expect(drawn(label, 'color')).toBe(RED)
    expect(drawn(label, 'fontWeight')).toBe('500')
  })

  it('the text of a draft follows its label upright, in the grey of secondary text', () => {
    renderDraft()
    const text = screen.getByText('half written')

    expect(drawn(text, 'fontStyle')).not.toBe('italic')
    expect(drawn(text, 'color')).toBe('var(--twake-palette-text-secondary)')
    expect(drawn(screen.getByText('Draft:'), 'fontStyle')).not.toBe('italic')
  })

  it('the line of a draft still reads « Draft: half written », on one line cut by an ellipsis', () => {
    renderDraft()
    const line = lineOf(
      screen.getByText('Draft:'),
      screen.getByText('half written')
    )

    expect(line.textContent).toBe('Draft: half written')
    const style = getComputedStyle(line)
    expect(style.whiteSpace).toBe('nowrap')
    expect(style.textOverflow).toBe('ellipsis')
    expect(style.overflow).toBe('hidden')
  })

  it('a draft takes the place of the last message', () => {
    renderDraft()

    expect(screen.queryByText(/the last message/)).toBeNull()
  })

  it('a detail (someone typing) stays in grey italics', () => {
    renderRow({ preview: 'the last message', detail: 'Bob is typing…' })
    const detail = screen.getByText('Bob is typing…')

    expect(drawn(detail, 'fontStyle')).toBe('italic')
    expect(drawn(detail, 'color')).toBe('var(--twake-palette-text-secondary)')
    expect(screen.queryByText(/the last message/)).toBeNull()
  })
})

// Clément, 2026-12-02: the name of the last file, shown as it is
describe('RoomRow, a plain preview', () => {
  it.each(['__init__.py', '1. Contract.pdf', '```notes.txt'])(
    'shows « %s » whole, its signs not read as Markdown',
    name => {
      renderRow({ sender: 'Bob', preview: name, isPreviewPlain: true })

      expect(screen.getByTestId('room-preview').textContent).toBe(name)
    }
  )

  it('any other preview still has its Markdown drawn', () => {
    renderRow({ sender: 'Bob', preview: 'For **Monday**' })

    expect(screen.getByTestId('room-preview').textContent).toBe('For Monday')
  })
})
