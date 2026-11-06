/** @jest-environment jsdom */
// Clément, 2026-11-06: « change de place l'icône 1 bleu d'un nouveau
// message : quand il y en a un, il remplace l'icône de groupe ». The unread
// count sits on the corner of the avatar, in place of the kind badge.
import { cleanup, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomRow, type RoomRowProps } from './RoomRow'

const renderRow = (props: Partial<RoomRowProps> = {}): void => {
  renderWithTheme(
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
}

/** The avatar of the row: the box that holds its picture. */
const avatarArea = (): HTMLElement => {
  const area = screen.getByTestId('picture').parentElement
  if (!area) throw new Error('the picture has no avatar box')
  return area
}

/** The badge sits on the avatar, not at the end of the text of the row. */
const expectOnAvatar = (badge: HTMLElement): void => {
  expect(avatarArea().contains(badge)).toBe(true)
  expect(badge.closest('[data-row-text]')).toBeNull()
}

describe('RoomRow, the unread count on the avatar', () => {
  it('an unread channel shows its count on its avatar, in place of its kind', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 3,
      sender: 'Bob',
      preview: 'Hello'
    })

    const badge = screen.getByRole('img', { name: '3 unread messages' })
    expect(badge.dataset.testid).toBe('unread-badge')
    expect(badge.textContent).toBe('3')
    expectOnAvatar(badge)
    expect(screen.queryByTestId('room-kind-badge')).toBeNull()
  })

  it('a row with nothing under its name shows its count on its avatar too', () => {
    renderRow({ kind: 'space', unreadCount: 3 })

    expectOnAvatar(screen.getByRole('img', { name: '3 unread messages' }))
    expect(screen.queryByTestId('room-kind-badge')).toBeNull()
  })

  // Clément, 2026-11-06: « quand on est tag on a @ ET 1, si on est tag je
  // veux juste @ »
  it.each([1, 5])(
    'a mention shows « @ » alone on the avatar, without its count (%i unread)',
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
      expectOnAvatar(badge)
      expect(screen.queryByTestId('room-kind-badge')).toBeNull()
    }
  )

  it('a mention with nothing else unread shows « @ » alone too', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 0,
      hasMention: true,
      unreadLabel: 'You were mentioned'
    })

    expect(
      screen.getByRole('img', { name: 'You were mentioned' }).textContent
    ).toBe('@')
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

  it('a muted room keeps its named count, on its avatar', () => {
    renderRow({
      kind: 'channel',
      unreadCount: 2,
      unreadLabel: '2 unread messages',
      mutedLabel: 'Muted',
      sender: 'Bob',
      preview: 'Hi'
    })

    expectOnAvatar(screen.getByRole('img', { name: '2 unread messages' }))
  })

  it('a row without a kind (the assistant) shows its count on its avatar', () => {
    renderRow({
      unreadCount: 1,
      unreadLabel: '1 unread message',
      preview: 'Hi'
    })

    expectOnAvatar(screen.getByRole('img', { name: '1 unread message' }))
  })

  it('a read room keeps its kind on its avatar and its ticks, no count', () => {
    renderRow({
      kind: 'channel',
      sender: 'You',
      preview: 'Done',
      tick: { isRead: true, label: 'Read' }
    })

    expect(screen.getByTestId('room-kind-badge').dataset.kind).toBe('channel')
    expect(avatarArea().contains(screen.getByTestId('room-kind-badge'))).toBe(
      true
    )
    expect(screen.queryByTestId('unread-badge')).toBeNull()
    expect(screen.getByRole('img', { name: 'Read' })).toBeTruthy()
  })
})

// The colours of the theme, as jsdom reads them: CSS variables of the scheme
const RED = 'var(--twake-palette-error-main)'
const ON_RED = 'var(--twake-palette-error-contrastText)'
const GREY = 'var(--twake-palette-action-disabledBackground)'

/** What the badge draws: each of its pills, its colours with its text. */
const drawnPills = (
  badge: HTMLElement
): { text: string; background: string; color: string }[] =>
  [badge, ...badge.querySelectorAll('*')]
    .filter(pill => pill.textContent && pill.children.length === 0)
    .map(pill => {
      const style = getComputedStyle(pill)
      return {
        text: pill.textContent,
        background: style.backgroundColor,
        color: style.color
      }
    })

// Clément, 2026-11-06: « et passe le badge en rouge »
describe('RoomRow, the unread badge is red', () => {
  it('an unread count on the avatar is white on red', () => {
    renderRow({ kind: 'channel', unreadCount: 3 })

    expect(
      drawnPills(screen.getByRole('img', { name: '3 unread messages' }))
    ).toEqual([{ text: '3', background: RED, color: ON_RED }])
  })

  it('a mention on the avatar is « @ » on red', () => {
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

  it('a muted room keeps its count in grey, not red (D187)', () => {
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

// Clément, 2026-11-06: the grey of the selected room (and of hover) reaches
// both edges of the list column; the gap of 8 px on each side becomes
// padding inside the row, so its avatar, name, time and chevron stay put.
describe('RoomRow, its background spans the whole list column', () => {
  it('a selected row has no margin on its sides: its grey reaches both edges', () => {
    renderRow({ isSelected: true })

    const box = horizontalBox(rowButton())
    expect([box.ml, box.mr]).toEqual([0, 0])
    // Nor does the item of the list around it hold the grey back
    const item = rowButton().closest('li')
    if (!item) throw new Error('the row is not an item of its list')
    const around = horizontalBox(item)
    expect([around.ml, around.mr, around.pl, around.pr]).toEqual([0, 0, 0, 0])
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
  it('draws the last message smaller than the name in the compact view, so the name stands out', () => {
    const compact = sizes(true)
    expect(compact.preview).toBeLessThan(compact.name)
  })

  it('draws the last message 2 px smaller in the compact view than in the comfortable one, the name unchanged', () => {
    const comfortable = sizes(false)
    const compact = sizes(true)
    expect(comfortable.preview - compact.preview).toBe(2)
    expect(compact.name).toBe(comfortable.name)
  })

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
