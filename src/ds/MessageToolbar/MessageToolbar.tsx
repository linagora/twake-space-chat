// Local design system: the actions of a message (quick reactions, reply,
// edit, delete), in the menu of its « … ». The quick ones are a toolbar at
// the head of the menu: one tab stop, the arrows move between its buttons
// (WAI-ARIA toolbar pattern). Candidate for twake-ui.
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import {
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  MenuList,
  Paper,
  Popover
} from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { ExpandMore } from '@/ds/icons'
import { EASE_OUT, MENU_TIMEOUT } from '@/ds/motion'
import { useOpenedOnce } from '@/ds/useOpenedOnce'

export interface MessageToolbarAction {
  label: string
  /** An icon, or an emoji for a quick reaction. */
  icon: ReactNode
  /** `anchor`: the button, to open a menu beside it. */
  onClick: (anchor: HTMLElement) => void
  /** Opens a menu: whether it is open, which keeps the toolbar shown. */
  isExpanded?: boolean
  'data-testid'?: string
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

/** The quick row floating above the top right of a message, on its hover:
 * on the edge of the hover box, never over a one-line bubble (D493). */
export function MessageHoverReactions({
  label,
  actions
}: {
  label: string
  actions: readonly MessageToolbarAction[]
}): ReactElement {
  return (
    <Paper
      data-testid="message-hover-reactions"
      elevation={2}
      sx={{
        position: 'absolute',
        // Touching the hover box: the pointer reaches it without a gap
        bottom: '100%',
        right: 8,
        zIndex: 1,
        borderRadius: '20px'
      }}
    >
      <MessageToolbar label={label} actions={actions} />
    </Paper>
  )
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
    if (!step) return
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
          onFocus={() => {
            setActive(index)
          }}
          onClick={event => {
            action.onClick(event.currentTarget)
          }}
          sx={{ width: 32, height: 32, fontSize: 18 }}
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
  onClick: () => void
  /** Of the row, for the tests and the analytics; a reader by default. */
  'data-testid'?: string
}

export interface MessageToolbarMenuItem {
  label: string
  /** Every item has one. */
  icon: ReactNode
  onClick: () => void
  /** Takes something away: drawn in the colour of an error. */
  isDestructive?: boolean
  /** A line above it: the first item of a new section. */
  startsSection?: boolean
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

/** How long the pointer rests on an item before its submenu opens, in ms. */
const SUBMENU_HOVER_DELAY = 300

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
  point
}: {
  /** Of the list of items, for the `aria-controls` of its button. */
  id?: string
  /** The name of the menu for screen readers. */
  label?: string
  anchor: HTMLElement | null
  /** Opens at the pointer (right click) rather than at `anchor`. */
  point?: { top: number; left: number } | null
  /** The toolbar of the quick actions, above the items. */
  header?: ReactNode
  items: readonly MessageToolbarMenuItem[]
  onClose: () => void
  /** `above` for the « … » at the foot of a message, `below` elsewhere. */
  placement?: 'above' | 'below'
  /** The edge of the anchor the menu lines up with. */
  align?: 'left' | 'right'
}): ReactElement | null {
  const isAbove = placement === 'above'
  // One per message: built at its first opening only
  const isBuilt = useOpenedOnce(anchor !== null || !!point)
  const [sub, setSub] = useState<{
    item: MessageToolbarMenuItem
    anchor: HTMLElement
  } | null>(null)
  // Hover opens a submenu only once the pointer rests on its item: one that
  // crosses it on its way to the reactions above never opens it, whose
  // backdrop would take the next click
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(
    () => () => {
      clearTimeout(hoverTimer.current)
    },
    []
  )
  if (!isBuilt) return null
  const list = (
    <>
      <MenuList id={id} aria-label={label} dense sx={{ p: 0 }}>
        {items.flatMap(item => [
          item.startsSection ? (
            <Divider
              key={`${item.label}-line`}
              component="li"
              sx={{ my: 0.5 }}
            />
          ) : null,
          <MenuItem
            key={item.label}
            aria-haspopup={item.submenu ? 'menu' : item['aria-haspopup']}
            aria-expanded={item.submenu ? sub?.item === item : undefined}
            data-testid={item['data-testid']}
            onClick={event => {
              if (item.submenu) {
                setSub({ item, anchor: event.currentTarget })
                return
              }
              onClose()
              item.onClick()
            }}
            onMouseEnter={event => {
              if (!item.submenu) return
              const target = event.currentTarget
              hoverTimer.current = setTimeout(() => {
                setSub({ item, anchor: target })
              }, SUBMENU_HOVER_DELAY)
            }}
            onMouseLeave={() => {
              clearTimeout(hoverTimer.current)
            }}
            onKeyDown={event => {
              if (item.submenu && event.key === 'ArrowRight') {
                event.preventDefault()
                setSub({ item, anchor: event.currentTarget })
              }
            }}
            sx={{
              borderRadius: 1.5,
              minHeight: 32,
              typography: 'body2',
              color: item.isDestructive ? 'error.main' : undefined,
              // twake-mui sizes the icon column to its icon, and greys it
              // with a rule of its own, which only a rule here outranks
              '& .MuiListItemIcon-root': {
                width: 16,
                flexShrink: 0,
                color: item.isDestructive ? 'error.main' : 'text.secondary',
                // The icons of the library set their own colour and fill
                ...(item.isDestructive && {
                  '& svg': { color: 'inherit' },
                  '& svg, & svg *': { fill: 'currentColor' }
                })
              }
            }}
          >
            <ListItemIcon aria-hidden>{item.icon}</ListItemIcon>
            <ListItemText disableTypography>{item.label}</ListItemText>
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
          </MenuItem>
        ])}
      </MenuList>
      <Menu
        anchorEl={sub?.anchor}
        open={sub !== null}
        onClose={() => {
          setSub(null)
        }}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        transitionDuration={MENU_TIMEOUT}
        slotProps={{
          list: { 'aria-label': sub?.item.submenu?.label },
          transition: { easing: EASE_OUT }
        }}
      >
        {(sub?.item.submenu?.rows ?? []).map(row => (
          <MenuItem
            key={row.key}
            data-testid={row['data-testid'] ?? 'message-seen-row'}
            onClick={() => {
              setSub(null)
              onClose()
              row.onClick()
            }}
            // Arrow left is the way back, as Escape
            onKeyDown={event => {
              if (event.key === 'ArrowLeft') setSub(null)
            }}
          >
            {row.avatar ? <ListItemIcon>{row.avatar}</ListItemIcon> : null}
            <ListItemText
              primary={row.label}
              secondary={row.secondary}
              slotProps={{ primary: { variant: 'body2' } }}
            />
          </MenuItem>
        ))}
      </Menu>
    </>
  )
  return (
    <Popover
      anchorEl={anchor}
      anchorReference={point ? 'anchorPosition' : 'anchorEl'}
      anchorPosition={point ?? undefined}
      open={anchor !== null || !!point}
      onClose={onClose}
      // At a right click (or the menu key) it is just there, as a context
      // menu; from its « … » it opens quickly and closes at once (Dxxx)
      transitionDuration={point ? 0 : MENU_TIMEOUT}
      // Without a toolbar the keyboard starts on the first item, once the
      // popover has entered, as Menu of MUI does: a focus set on mount is
      // taken back by the focus trap in StrictMode
      disableAutoFocus={header === undefined}
      anchorOrigin={{
        vertical: isAbove ? 'top' : 'bottom',
        horizontal: align
      }}
      transformOrigin={{
        vertical: isAbove ? 'bottom' : 'top',
        horizontal: point ? 'left' : align
      }}
      slotProps={{
        paper: {
          elevation: header === undefined ? 2 : 0,
          sx:
            header === undefined
              ? { ...SURFACE, [isAbove ? 'mb' : 'mt']: 0.5, minWidth: 200 }
              : {
                  // Two cards, as the mockup: the quick actions in a pill,
                  // the menu under it (D171). The paper only places them
                  [isAbove ? 'mb' : 'mt']: 0.5,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 0.5,
                  overflow: 'visible',
                  background: 'none'
                }
        },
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
      {header === undefined ? null : (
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
            backdropFilter: 'blur(8px)'
          })}
        >
          {header}
        </Paper>
      )}
      {header === undefined ? (
        list
      ) : (
        <Paper
          elevation={2}
          data-testid="message-menu-items"
          sx={{ p: 0.5, minWidth: 200, borderRadius: '16px' }}
        >
          {list}
        </Paper>
      )}
    </Popover>
  )
}
