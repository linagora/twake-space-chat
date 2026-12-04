// Local design system: the actions of a message (quick reactions, reply,
// edit, delete), in the menu of its « … ». The quick ones are a toolbar at
// the head of the menu: one tab stop, the arrows move between its buttons
// (WAI-ARIA toolbar pattern). Candidate for twake-ui.
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefObject
} from 'react'
import { createPortal } from 'react-dom'

import {
  Divider,
  ListItemIcon,
  ListItemText,
  MenuItem,
  MenuList,
  Paper,
  Popover,
  Popper,
  Typography,
  type SxProps,
  type Theme
} from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { hasCommandModifier } from '@/ds/commandModifier'
import { ExpandMore } from '@/ds/icons'
import { EASE_OUT, MENU_TIMEOUT } from '@/ds/motion'
import { useOpenedOnce } from '@/ds/useOpenedOnce'

export interface MessageToolbarAction {
  label: string
  /** An icon, or an emoji for a quick reaction. */
  icon: ReactNode
  /** `anchor`: the button, to open a menu beside it; `isPointer`: a mouse
   * click rather than the keyboard (`detail` is 0 for a key press). */
  onClick: (anchor: HTMLElement, isPointer: boolean) => void
  /** Opens a menu: whether it is open, which keeps the toolbar shown. */
  isExpanded?: boolean
  /** A toggle (a quick reaction): whether it is on, drawn selected. */
  isPressed?: boolean
  'data-testid'?: string
}

/** A button that is on: the primary tint of a reaction the user gave
 * (ReactionChips), opaque over the menu. */
const PRESSED = {
  backgroundColor: (theme: Theme): string =>
    `color-mix(in srgb, ${theme.vars.palette.primary.main} 16%, ${theme.vars.palette.background.paper})`
}

/** The look of the toolbar, shared by the menu that holds it. */
const SURFACE = { p: 0.25, borderRadius: 2 } as const

export const KEY_STEPS: Record<
  string,
  (index: number, count: number) => number
> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index + count - 1) % count,
  Home: () => 0,
  End: (_index, count) => count - 1
}

export type HoverAlign = 'left' | 'right' | 'bubble' | 'safe-bubble'

/** A ref to the box of the bubble of a message, which `MessageBubble`
 * provides: the quick row is drawn inside it (a portal), so that it is placed
 * against the bubble and not against the whole hover row, where the Reply /
 * « … » pill stands between the two. A stable ref, not state: the bubble does
 * not render again to tell its box. Null outside a bubble. */
export const HoverReactionsHost =
  createContext<RefObject<HTMLElement | null> | null>(null)

/** The top of what is visible of `element`: the highest edge among the boxes
 * around it that cut what overflows them (the timeline that scrolls), or the
 * window. */
function visibleTopOf(element: HTMLElement): number {
  let top = 0
  for (let box = element.parentElement; box; box = box.parentElement) {
    if (getComputedStyle(box).overflowY !== 'visible') {
      top = Math.max(top, box.getBoundingClientRect().top)
    }
  }
  return top
}

/** Above its message, or below it where the timeline would cut its top (the
 * first message on screen). Measured as it shows, in the same task: nothing
 * is painted in between. */
function placeHoverRow(row: HTMLElement): void {
  row.removeAttribute('data-below')
  if (row.getBoundingClientRect().top < visibleTopOf(row)) {
    row.setAttribute('data-below', '')
  }
}

/** The quick row floating above a message, on its hover: touching the top of
 * the hover box, never over a one-line bubble (D493); under the message
 * where there is no room above it.
 *
 * Used by: MessageToolbarFor (a message, an album tile). */
export function MessageHoverReactions({
  label,
  actions,
  align = 'right'
}: {
  label: string
  actions: readonly MessageToolbarAction[]
  /** The edge it holds: `bubble`, the right edge of the bubble of the
   * message, the row growing to the left when it is the wider (D493);
   * `safe-bubble`, for a bubble on the left: the same, falling back to the
   * left edge of the bubble (+ 8 px) when the row is wider, so that the row is not cut
   * by the message row or the window; `left`
   * or `right` (the default), the edge of its box for an album tile, so that
   * it grows over the album (D622). */
  align?: HoverAlign
}): ReactElement | null {
  const hostRef = useContext(HoverReactionsHost)
  const isOnBubble = align === 'bubble' || align === 'safe-bubble'
  // The bubble box is read once, before the first paint (the bubble is
  // committed before its toolbar): only this small component renders twice
  const [host, setHost] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    setHost(hostRef?.current ?? null)
  }, [hostRef])
  const rowRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = rowRef.current
    const hover =
      row?.parentElement?.closest<HTMLElement>('[data-message-hover]') ??
      row?.parentElement
    if (!row || !hover) return
    const place = (): void => {
      placeHoverRow(row)
    }
    hover.addEventListener('pointerenter', place)
    hover.addEventListener('focusin', place)
    return () => {
      hover.removeEventListener('pointerenter', place)
      hover.removeEventListener('focusin', place)
    }
  }, [host])
  // Drawn once the bubble is there
  if (isOnBubble && !host) return null
  const row = (
    <Paper
      ref={rowRef}
      data-testid="message-hover-reactions"
      // Shown by the hover of the message, as its toolbar (MessageBubble)
      data-message-hover-reactions={isOnBubble || undefined}
      elevation={2}
      sx={{
        position: 'absolute',
        // Touching the hover box: the pointer reaches it without a gap
        bottom: '100%',
        // `safe-bubble`: `justify-self: safe end` sits on the right edge when
        // the row fits and on the left one when it is wider (an auto margin
        // would spill out on the left). The Paper stays the direct child of
        // the bubble, whose rules gate its pointer: no wrapper to catch it.
        ...(align === 'safe-bubble'
          ? // left 8: the row starts 8 px right of the bubble edge (D677)
            { left: 8, right: 0, width: 'max-content', justifySelf: 'safe end' }
          : isOnBubble
            ? { right: 0, width: 'max-content' }
            : { [align]: 8 }),
        zIndex: 1,
        borderRadius: '20px',
        // Touching the foot of the hover box; outranks the place above a
        // quote (`bubbleUnderQuote`)
        '&&[data-below]': { top: '100%', bottom: 'auto' }
      }}
    >
      <MessageToolbar label={label} actions={actions} />
    </Paper>
  )
  return isOnBubble && host ? createPortal(row, host) : row
}

export function MessageToolbar({
  label,
  actions
}: {
  /** Names the group for screen readers: « Message actions ». */
  label: string
  actions: readonly MessageToolbarAction[]
}): ReactElement {
  const [active, setActive] = useState(0)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const current = Math.min(active, actions.length - 1)

  const move = (event: KeyboardEvent): void => {
    const step = KEY_STEPS[event.key]
    // A modified arrow is a shortcut of the page (Settings › Shortcuts)
    if (!step || hasCommandModifier(event)) return
    event.preventDefault()
    // The arrows of the toolbar are not those of the timeline
    event.stopPropagation()
    const next = step(current, actions.length)
    setActive(next)
    buttons.current[next]?.focus()
  }

  return (
    <Paper
      role="toolbar"
      aria-label={label}
      elevation={0}
      onKeyDown={move}
      sx={{
        display: 'flex',
        gap: 0.25,
        ...SURFACE,
        background: 'none',
        borderRadius: '20px'
      }}
    >
      {actions.map((action, index) => (
        <IconAction
          key={action.label}
          ref={(element: HTMLButtonElement | null) => {
            buttons.current[index] = element
          }}
          size="small"
          tabIndex={index === current ? 0 : -1}
          label={action.label}
          data-testid={action['data-testid']}
          {...(action.isExpanded === undefined
            ? {}
            : {
                'aria-haspopup': 'menu' as const,
                'aria-expanded': action.isExpanded
              })}
          aria-pressed={action.isPressed}
          onFocus={() => {
            setActive(index)
          }}
          onClick={event => {
            action.onClick(event.currentTarget, event.detail > 0)
          }}
          sx={[
            { width: 32, height: 32, fontSize: 18 },
            action.isPressed === true && PRESSED
          ]}
        >
          {action.icon}
        </IconAction>
      ))}
    </Paper>
  )
}

/** A row of a submenu: a person or an option, a press opens what it leads to. */
export interface MessageToolbarSubmenuRow {
  key: string
  label: string
  secondary?: string
  /** A person shows one; an option may go without. */
  avatar?: ReactNode
  /** Drawn at the end of the row (the emojis of a person who reacted). */
  trailing?: ReactNode
  onClick: () => void
  /** Of the row, for the tests and the analytics; a reader by default. */
  'data-testid'?: string
}

export interface MessageToolbarMenuItem {
  label: string
  /** Every item has one. */
  icon: ReactNode
  /** The click, or the Enter of the keyboard (`detail` 0), on the item. */
  onClick: (event: MouseEvent) => void
  /** Takes something away: drawn in the colour of an error. */
  isDestructive?: boolean
  /** A line above it: the first item of a new section. */
  startsSection?: boolean
  /** Shown disabled, this reason under its label; a press only closes the menu. */
  disabledReason?: string
  /** Shown disabled with no reason (one not ready yet); a press only closes. */
  isDisabled?: boolean
  /** The item opens a dialog. */
  'aria-haspopup'?: 'dialog'
  /** The item opens a submenu (arrow right, press or hover) with these rows. */
  submenu?: {
    /** Names the submenu for screen readers. */
    label: string
    rows: readonly MessageToolbarSubmenuRow[]
    /** Drawn at the end of the item, before its chevron. */
    trailing?: ReactNode
  }
  'data-testid'?: string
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

/** Keeps the submenu inside the viewport on both axes, 8 px from its edges. */
const SUBMENU_INSIDE_SCREEN = [
  {
    name: 'preventOverflow',
    options: { altAxis: true, tether: false, padding: 8 }
  }
]

/**
 * The submenu of an item of the menu of a message: a Popper beside the item,
 * drawn inside the menu, so that it takes no pointer and hides nothing.
 *
 * Used by: MenuItems.
 */
function Submenu({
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
  submenu: NonNullable<MessageToolbarMenuItem['submenu']>
  /** Its first row takes the focus. */
  isFocused: boolean
  onEnter: () => void
  onLeave: () => void
  /** Arrow left or Escape: back to the item. */
  onBack: () => void
  onPick: (row: MessageToolbarSubmenuRow) => void
}): ReactElement {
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
      modifiers={SUBMENU_INSIDE_SCREEN}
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
          {submenu.rows.map(row => (
            <MenuItem
              key={row.key}
              data-testid={row['data-testid'] ?? 'message-seen-row'}
              onClick={() => {
                onPick(row)
              }}
            >
              {row.avatar ? <ListItemIcon>{row.avatar}</ListItemIcon> : null}
              <ListItemText
                primary={row.label}
                secondary={row.secondary}
                slotProps={{ primary: { variant: 'body2' } }}
              />
              {row.trailing}
            </MenuItem>
          ))}
        </MenuList>
      </Paper>
    </Popper>
  )
}

/** The look of an item of the menu; one that takes away is in red. */
function itemSx(isDestructive: boolean): SxProps<Theme> {
  return {
    borderRadius: 1.5,
    minHeight: 32,
    typography: 'body2',
    color: isDestructive ? 'error.main' : undefined,
    // Disabled with its reason: greyed, the reason still easy to read
    '&[aria-disabled="true"]': {
      color: 'text.disabled',
      cursor: 'default',
      '& p': { color: 'text.secondary' }
    },
    // twake-mui sizes the icon column to its icon, and greys it with a rule
    // of its own, which only a rule here outranks
    '& .MuiListItemIcon-root': {
      width: 16,
      flexShrink: 0,
      color: isDestructive ? 'error.main' : 'text.secondary',
      // The icons of the library set their own colour and fill
      ...(isDestructive && {
        '& svg': { color: 'inherit' },
        '& svg, & svg *': { fill: 'currentColor' }
      })
    }
  }
}

/** What an item of the menu shows: its icon, its label, and the chevron of
 * its submenu after what the submenu puts there. Used by: MenuEntry. */
/** Shown disabled: with a reason, or not ready yet. */
const isItemDisabled = (item: MessageToolbarMenuItem): boolean =>
  item.isDisabled === true || Boolean(item.disabledReason)

function ItemContent({ item }: { item: MessageToolbarMenuItem }): ReactElement {
  return (
    <>
      <ListItemIcon aria-hidden>{item.icon}</ListItemIcon>
      <ListItemText
        disableTypography
        secondary={
          item.disabledReason ? (
            <Typography variant="caption" component="p">
              {item.disabledReason}
            </Typography>
          ) : null
        }
      >
        {item.label}
      </ListItemText>
      {item.submenu ? (
        <>
          {item.submenu.trailing}
          <ExpandMore
            width={16}
            height={16}
            fill="currentColor"
            aria-hidden
            style={{ transform: 'rotate(-90deg)', marginLeft: 4 }}
          />
        </>
      ) : null}
    </>
  )
}

/**
 * An item of the menu of a message. One with a submenu opens it on a press
 * or arrow right; the pointer resting on any item tells the menu, which
 * decides what its submenu does (`MenuItems`). Used by: MenuItems.
 */
function MenuEntry({
  item,
  isExpanded,
  onOpen,
  onRest,
  onLeave,
  onPick
}: {
  item: MessageToolbarMenuItem
  /** Its submenu is open. */
  isExpanded: boolean
  /** Opens its submenu beside `anchor`, its first row focused. */
  onOpen: (anchor: HTMLElement) => void
  onRest: (anchor: HTMLElement) => void
  onLeave: () => void
  /** An item without a submenu: closes the menu and runs it. */
  onPick: (event: MouseEvent) => void
}): ReactElement {
  return (
    <MenuItem
      aria-haspopup={item.submenu ? 'menu' : item['aria-haspopup']}
      aria-expanded={item.submenu ? isExpanded : undefined}
      data-testid={item['data-testid']}
      // Not MUI's `disabled`, which takes the item out of the keyboard: a
      // screen reader still reaches it and reads why
      aria-disabled={isItemDisabled(item) ? true : undefined}
      onClick={event => {
        if (item.submenu) onOpen(event.currentTarget)
        else onPick(event.nativeEvent)
      }}
      // Only once the pointer rests on an item: one that crosses it on its
      // way to the reactions above, or to the submenu, changes nothing
      onMouseEnter={event => {
        onRest(event.currentTarget)
      }}
      onMouseLeave={onLeave}
      onKeyDown={event => {
        if (item.submenu && event.key === 'ArrowRight') {
          event.preventDefault()
          onOpen(event.currentTarget)
        }
      }}
      sx={itemSx(item.isDestructive === true)}
    >
      <ItemContent item={item} />
    </MenuItem>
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
function useSubmenu(items: readonly MessageToolbarMenuItem[]): {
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

/**
 * The items of the menu of a message, and the submenu of one of them
 * (« N Seen », « Translate »).
 *
 * The submenu is a Popper, not a Menu: no backdrop takes the pointer, and the
 * other items stay within reach of the pointer and of screen readers (D623).
 * It follows the pointer (`useSubmenu`). It is drawn inside the menu
 * (`disablePortal`): the focus trap of the menu lets the keyboard in, and it
 * opens in the document of the menu, the overlay of Twake Space too. Its
 * state lives here, under the Popover of the menu, which unmounts it on
 * close: a menu opened again starts without a submenu.
 *
 * Used by: MessageToolbarMenu.
 */
function MenuItems({
  id,
  label,
  items,
  onClose
}: {
  id?: string
  label?: string
  items: readonly MessageToolbarMenuItem[]
  onClose: () => void
}): ReactElement {
  const submenu = useSubmenu(items)
  const { shown } = submenu
  // Looked up at each render: the readers of « Seen » arrive while it is open
  const content = shown ? items[shown.index]?.submenu : undefined

  return (
    <>
      <MenuList id={id} aria-label={label} dense sx={{ p: 0 }}>
        {items.flatMap((item, index) => [
          item.startsSection ? (
            <Divider
              key={`${item.label}-line`}
              component="li"
              sx={{ my: 0.5 }}
            />
          ) : null,
          <MenuEntry
            // Not by its label, which may change while its submenu is open
            // (« 3 Seen »): a new node would leave the submenu anchored to
            // the old one
            key={item['data-testid'] ?? item.label}
            item={item}
            isExpanded={shown?.index === index}
            onOpen={anchor => {
              submenu.open(index, anchor)
            }}
            onRest={anchor => {
              submenu.rest(index, anchor)
            }}
            onLeave={submenu.leave}
            onPick={event => {
              onClose()
              // A press on a disabled item only closes the menu
              if (!isItemDisabled(item)) item.onClick(event)
            }}
          />
        ])}
      </MenuList>
      {shown && content ? (
        <Submenu
          ref={submenu.ref}
          anchor={shown.anchor}
          submenu={content}
          isFocused={shown.isFocused}
          onEnter={submenu.keep}
          onLeave={submenu.leave}
          onBack={submenu.close}
          onPick={row => {
            onClose()
            row.onClick()
          }}
        />
      ) : null}
    </>
  )
}

/** The paper of the menu: a card of its own, or, under a toolbar, only the
 * place of the two cards of `MenuCards`. */
function menuPaper(
  hasHeader: boolean,
  isAbove: boolean
): { elevation: number; sx: SxProps<Theme> } {
  const gap = { [isAbove ? 'mb' : 'mt']: 0.5 }
  return hasHeader
    ? {
        elevation: 0,
        sx: {
          // Two cards, as the mockup: the quick actions in a pill, the menu
          // under it (D171). The paper only places them
          ...gap,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 0.5,
          overflow: 'visible',
          background: 'none'
        }
      }
    : { elevation: 2, sx: { ...SURFACE, ...gap, minWidth: 200 } }
}

/** The toolbar of the quick actions in a pill, the items in a card under
 * it; without a toolbar, the items alone. Used by: MessageToolbarMenu. */
function MenuCards({
  header,
  children
}: {
  header: ReactNode
  children: ReactNode
}): ReactElement {
  if (header === undefined) return <>{children}</>
  return (
    <>
      <Paper
        elevation={2}
        data-testid="message-menu-quick"
        // Only the background is see-through, the buttons stay opaque
        sx={theme => ({
          borderRadius: '20px',
          backgroundColor: theme.alpha(
            theme.vars.palette.background.paper,
            0.8
          ),
          backdropFilter: 'blur(8px)',
          // Asked for less transparency: opaque, nothing blurred behind it
          '@media (prefers-reduced-transparency: reduce)': {
            backgroundColor: theme.vars.palette.background.paper,
            backdropFilter: 'none'
          }
        })}
      >
        {header}
      </Paper>
      <Paper
        elevation={2}
        data-testid="message-menu-items"
        sx={{ p: 0.5, minWidth: 200, borderRadius: '16px' }}
      >
        {children}
      </Paper>
    </>
  )
}

/**
 * Where the menu of a message stands against its « … »: above it at the foot
 * of a message, below it elsewhere; at the pointer it grows from its left.
 * Used by: MessageToolbarMenu.
 */
function menuOrigins(
  isAbove: boolean,
  align: 'left' | 'right',
  isAtPointer: boolean
): Pick<ComponentProps<typeof Popover>, 'anchorOrigin' | 'transformOrigin'> {
  return {
    anchorOrigin: { vertical: isAbove ? 'top' : 'bottom', horizontal: align },
    transformOrigin: {
      vertical: isAbove ? 'bottom' : 'top',
      horizontal: isAtPointer ? 'left' : align
    }
  }
}

/**
 * The menu of the « … » of a message, with the toolbar at its head.
 */
export function MessageToolbarMenu({
  id,
  label,
  anchor,
  header,
  items,
  onClose,
  placement = 'above',
  align = 'right',
  point,
  isInstant = false,
  disableRestoreFocus
}: {
  /** Of the list of items, for the `aria-controls` of its button. */
  id?: string
  /** The name of the menu for screen readers. */
  label?: string
  anchor: HTMLElement | null
  /** Opens at the pointer (right click) rather than at `anchor`. */
  point?: { top: number; left: number } | null
  /** Opens with no motion, as at a right click, though anchored. */
  isInstant?: boolean
  /** The toolbar of the quick actions, above the items. */
  header?: ReactNode
  items: readonly MessageToolbarMenuItem[]
  onClose: () => void
  /** `above` for the « … » at the foot of a message, `below` elsewhere. */
  placement?: 'above' | 'below'
  /** The edge of the anchor the menu lines up with. */
  align?: 'left' | 'right'
  /** Opened with the pointer: closing leaves the keyboard where it was. */
  disableRestoreFocus?: boolean
}): ReactElement | null {
  const isAbove = placement === 'above'
  const isOpen = anchor !== null || !!point
  // One per message: built at its first opening only
  const isBuilt = useOpenedOnce(isOpen)
  if (!isBuilt) return null
  return (
    <Popover
      anchorEl={anchor}
      anchorReference={point ? 'anchorPosition' : 'anchorEl'}
      anchorPosition={point ?? undefined}
      open={isOpen}
      onClose={onClose}
      // At a right click (or the menu key) it is just there, as a context
      // menu; from its « … » it opens quickly and closes at once (D633)
      transitionDuration={point || isInstant ? 0 : MENU_TIMEOUT}
      disableRestoreFocus={disableRestoreFocus}
      // Without a toolbar the keyboard starts on the first item, once the
      // popover has entered, as Menu of MUI does: a focus set on mount is
      // taken back by the focus trap in StrictMode
      disableAutoFocus={header === undefined}
      {...menuOrigins(isAbove, align, !!point)}
      slotProps={{
        paper: menuPaper(header !== undefined, isAbove),
        transition: {
          easing: EASE_OUT,
          onEntering: (element: HTMLElement) => {
            // The first action: the toolbar at the head, else the first item
            element
              .querySelector<HTMLElement>(
                '[role="toolbar"] [tabindex="0"], [role="menuitem"]'
              )
              ?.focus()
          }
        }
      }}
    >
      <MenuCards header={header}>
        <MenuItems id={id} label={label} items={items} onClose={onClose} />
      </MenuCards>
    </Popover>
  )
}
