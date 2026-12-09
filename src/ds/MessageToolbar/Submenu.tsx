// The submenu of an item of the menu of a message, and of a row of a submenu
// (« AI » › « Translate » › the languages): one component that opens itself
// again for a row that has a submenu of its own.
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefObject
} from 'react'

import {
  ListItemIcon,
  ListItemText,
  MenuItem,
  MenuList,
  Paper,
  Popper
} from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { ExpandMore } from '@/ds/icons'

import { rowSize } from './rowSize'

/** A row of a submenu: a person or an option, a press opens what it leads to. */
export interface MessageToolbarSubmenuRow {
  key: string
  label: string
  secondary?: string
  /** A person shows one; an option may go without. */
  avatar?: ReactNode
  /** Drawn at the end of the row (the emojis of a person who reacted). */
  trailing?: ReactNode
  /** The press, or the Enter of the keyboard, on a row without a submenu. */
  onClick: (event: MouseEvent) => void
  /** The row opens a submenu of its own (arrow right, press or hover). */
  submenu?: MessageToolbarSubmenu
  /** Of the row, for the tests and the analytics; a reader by default. */
  'data-testid'?: string
}

/** What opens beside an item or a row: its rows. */
export interface MessageToolbarSubmenu {
  /** Names the submenu for screen readers. */
  label: string
  rows: readonly MessageToolbarSubmenuRow[]
  /** Drawn at the end of the item, before its chevron. */
  trailing?: ReactNode
}

/** How long the pointer rests on an item before its submenu opens, and
 * stays away from an item and its submenu before it closes, in ms. */
const SUBMENU_HOVER_DELAY = 300

/** The submenu shown: of the item at this place, beside `anchor`. */
interface OpenSubmenu {
  /** Its place in the items, which stays: its label may not (« 3 Seen »). */
  index: number
  anchor: HTMLElement
  /** Opened by a press or the keyboard: its first row takes the focus. */
  isFocused: boolean
}

/** Keeps the submenu inside the viewport on both axes, 8 px from its edges.
 * The boundary is the page, not the default clipping parents: a nested level
 * sits in the scrolling Paper of its parent level, which would otherwise
 * count as its box and push it back over its anchor row. */
const submenuInsideScreen = (anchor: HTMLElement): object[] => [
  {
    name: 'preventOverflow',
    options: {
      altAxis: true,
      tether: false,
      padding: 8,
      boundary: anchor.ownerDocument.body
    }
  },
  { name: 'flip', options: { boundary: anchor.ownerDocument.body } }
]

/**
 * A row of a submenu. One with a submenu of its own shows a chevron and opens
 * it on a press or arrow right; any other runs on a press.
 *
 * Used by: Submenu.
 */
function SubmenuRow({
  row,
  isExpanded,
  onOpen,
  onRest,
  onLeave,
  onPick
}: {
  row: MessageToolbarSubmenuRow
  isExpanded: boolean
  onOpen: (anchor: HTMLElement) => void
  onRest: (anchor: HTMLElement) => void
  onLeave: () => void
  onPick: (row: MessageToolbarSubmenuRow, event: MouseEvent) => void
}): ReactElement {
  const isDense = useDense()
  return (
    <MenuItem
      sx={rowSize(isDense)}
      aria-haspopup={row.submenu ? 'menu' : undefined}
      aria-expanded={row.submenu ? isExpanded : undefined}
      data-testid={row['data-testid'] ?? 'message-seen-row'}
      onClick={event => {
        if (row.submenu) onOpen(event.currentTarget)
        else onPick(row, event.nativeEvent)
      }}
      onMouseEnter={event => {
        onRest(event.currentTarget)
      }}
      onMouseLeave={onLeave}
      onKeyDown={event => {
        if (row.submenu && event.key === 'ArrowRight') {
          event.preventDefault()
          onOpen(event.currentTarget)
        }
      }}
    >
      {row.avatar ? <ListItemIcon>{row.avatar}</ListItemIcon> : null}
      <ListItemText
        primary={row.label}
        secondary={row.secondary}
        slotProps={{ primary: { variant: 'body2' } }}
      />
      {row.trailing}
      {row.submenu ? (
        <ExpandMore
          width={16}
          height={16}
          fill="currentColor"
          aria-hidden
          style={{ transform: 'rotate(-90deg)', marginLeft: 4 }}
        />
      ) : null}
    </MenuItem>
  )
}

/**
 * The submenu of an item of the menu of a message: a Popper beside the item,
 * drawn inside the menu, so that it takes no pointer and hides nothing. A row
 * with a submenu of its own opens another one of these, beside the row, with
 * the same hover rules (`useSubmenu`); arrow left and Escape close that one
 * alone and give the focus back to its row.
 *
 * Used by: MenuItems, and Submenu for a nested one.
 */
export function Submenu({
  ref,
  anchor,
  submenu,
  isFocused,
  onEnter,
  onLeave,
  onBack,
  onPick
}: {
  ref: Ref<HTMLDivElement>
  anchor: HTMLElement
  submenu: MessageToolbarSubmenu
  /** Its first row takes the focus. */
  isFocused: boolean
  onEnter: () => void
  onLeave: () => void
  /** Arrow left or Escape: back to the item. */
  onBack: () => void
  /** A row without a submenu: the menu closes and runs it. */
  onPick: (row: MessageToolbarSubmenuRow, event: MouseEvent) => void
}): ReactElement {
  const nested = useSubmenu(submenu.rows)
  const { shown } = nested
  const content = shown ? submenu.rows[shown.index]?.submenu : undefined
  return (
    <Popper
      open
      anchorEl={anchor}
      placement="right-start"
      disablePortal
      // Out of the scroll box of the menu, which would cut it
      popperOptions={{ strategy: 'fixed' }}
      // Beside the item, on the left when the right lacks room; where
      // neither side has room (a phone, the menu at its right edge), it
      // slides along the item, over the menu, rather than off the screen
      modifiers={submenuInsideScreen(anchor)}
      sx={{ zIndex: 1 }}
    >
      <Paper
        ref={ref}
        elevation={8}
        onMouseEnter={onEnter}
        onMouseLeave={onLeave}
        sx={{
          p: 0.5,
          borderRadius: '16px',
          maxHeight: '50dvh',
          overflowY: 'auto'
        }}
      >
        <MenuList
          // A new list for each item: its first row takes the focus again
          key={submenu.label}
          aria-label={submenu.label}
          autoFocusItem={isFocused}
          dense
          sx={{ p: 0 }}
          // Arrow left is the way back, as Escape, which closes the submenu
          // alone: the menu would take it to close itself
          onKeyDown={event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'Escape') return
            event.preventDefault()
            event.stopPropagation()
            onBack()
          }}
        >
          {submenu.rows.map((row, index) => (
            <SubmenuRow
              key={row.key}
              row={row}
              isExpanded={shown?.index === index}
              onOpen={rowAnchor => {
                nested.open(index, rowAnchor)
              }}
              onRest={rowAnchor => {
                nested.rest(index, rowAnchor)
              }}
              onLeave={nested.leave}
              onPick={onPick}
            />
          ))}
        </MenuList>
        {shown && content ? (
          <Submenu
            ref={nested.ref}
            anchor={shown.anchor}
            submenu={content}
            isFocused={shown.isFocused}
            onEnter={nested.keep}
            onLeave={nested.leave}
            onBack={nested.close}
            onPick={onPick}
          />
        ) : null}
      </Paper>
    </Popper>
  )
}

/**
 * Which submenu of the menu of a message is open, and the one timer that
 * makes it follow the pointer: resting on an item (`rest`) opens its
 * submenu or closes the open one, leaving the item or the submenu (`leave`)
 * closes it, coming back to either (`keep`) stops that. Each waits
 * SUBMENU_HOVER_DELAY; a press or the keyboard (`open`, `close`) does not.
 *
 * Used by: MenuItems.
 */
export function useSubmenu(
  items: readonly { submenu?: MessageToolbarSubmenu }[]
): {
  shown: OpenSubmenu | null
  /** Of the drawn submenu, to know whether it holds the focus. */
  ref: RefObject<HTMLDivElement | null>
  /** Of an item that has a submenu. */
  open: (index: number, anchor: HTMLElement) => void
  rest: (index: number, anchor: HTMLElement) => void
  leave: () => void
  keep: () => void
  close: () => void
} {
  const [shown, setShown] = useState<OpenSubmenu | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    []
  )
  const keep = (): void => {
    clearTimeout(timer.current)
  }
  const show = (next: OpenSubmenu | null): void => {
    keep()
    // A Popper is no Menu: nothing gives the focus back to the item
    const anchor = shown?.anchor
    if (anchor && ref.current?.contains(anchor.ownerDocument.activeElement))
      anchor.focus()
    setShown(next)
  }
  const later = (next: OpenSubmenu | null): void => {
    keep()
    timer.current = setTimeout(() => {
      show(next)
    }, SUBMENU_HOVER_DELAY)
  }
  return {
    shown,
    ref,
    open: (index, anchor) => {
      show({ index, anchor, isFocused: true })
    },
    rest: (index, anchor) => {
      if (shown?.index === index) keep()
      // Another item: its submenu, or none
      else
        later(
          items[index]?.submenu ? { index, anchor, isFocused: false } : null
        )
    },
    leave: () => {
      later(null)
    },
    keep,
    close: () => {
      show(null)
    }
  }
}
