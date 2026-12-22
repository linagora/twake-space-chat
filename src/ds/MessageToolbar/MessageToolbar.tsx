import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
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
  Typography,
  type SxProps,
  type Theme
} from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { hasCommandModifier } from '@/ds/commandModifier'
import { ExpandMore } from '@/ds/icons'
import { EASE_OUT, MENU_TIMEOUT } from '@/ds/motion'
import { useOpenedOnce } from '@/ds/useOpenedOnce'

import { Submenu, useSubmenu, type MessageToolbarSubmenu } from './Submenu'
import { rowSize } from './rowSize'

export interface MessageToolbarAction {
  label: string
  icon: ReactNode
  onClick: (anchor: HTMLElement, isPointer: boolean) => void
  isExpanded?: boolean
  isPressed?: boolean
  'data-testid'?: string
}

const PRESSED = {
  backgroundColor: (theme: Theme): string =>
    `color-mix(in srgb, ${theme.vars.palette.primary.main} 16%, ${theme.vars.palette.background.paper})`
}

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

export function moveAmongButtons(event: KeyboardEvent<HTMLElement>): void {
  const step = KEY_STEPS[event.key]
  if (!step || hasCommandModifier(event)) return
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>('button')
  )
  const index = buttons.indexOf(event.target as HTMLElement)
  if (index < 0) return
  event.preventDefault()
  event.stopPropagation()
  buttons[step(index, buttons.length)]?.focus()
}

export type HoverAlign = 'left' | 'right' | 'bubble' | 'safe-bubble'

export const HoverReactionsHost =
  createContext<RefObject<HTMLElement | null> | null>(null)

export function MessageHoverReactions({
  label,
  actions,
  align = 'right'
}: {
  label: string
  actions: readonly MessageToolbarAction[]
  align?: HoverAlign
}): ReactElement | null {
  const hostRef = useContext(HoverReactionsHost)
  const isOnBubble = align === 'bubble' || align === 'safe-bubble'
  const [host, setHost] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    setHost(hostRef?.current ?? null)
  }, [hostRef])
  if (isOnBubble && !host) return null
  const row = (
    <Paper
      data-testid="message-hover-reactions"
      data-message-hover-reactions={isOnBubble || undefined}
      elevation={2}
      sx={{
        position: 'absolute',
        bottom: '100%',
        ...(align === 'safe-bubble'
          ? { left: 8, right: 0, width: 'max-content', justifySelf: 'safe end' }
          : isOnBubble
            ? { right: 0, width: 'max-content' }
            : { [align]: 8 }),
        zIndex: 1,
        borderRadius: '20px'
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
  label: string
  actions: readonly MessageToolbarAction[]
}): ReactElement {
  const [active, setActive] = useState(0)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const current = Math.min(active, actions.length - 1)

  const move = (event: KeyboardEvent): void => {
    const step = KEY_STEPS[event.key]
    if (!step || hasCommandModifier(event)) return
    event.preventDefault()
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

export interface MessageToolbarMenuItem {
  label: string
  icon: ReactNode
  onClick: (event: MouseEvent) => void
  isDestructive?: boolean
  startsSection?: boolean
  disabledReason?: string
  isDisabled?: boolean
  'aria-haspopup'?: 'dialog'
  submenu?: MessageToolbarSubmenu
  'data-testid'?: string
}

function itemSx(isDestructive: boolean, isDense: boolean): SxProps<Theme> {
  return {
    borderRadius: 1.5,
    ...rowSize(isDense),
    typography: 'body2',
    color: isDestructive ? 'error.main' : undefined,
    '&[aria-disabled="true"]': {
      color: 'text.disabled',
      cursor: 'default',
      '& p': { color: 'text.secondary' }
    },
    '& .MuiListItemIcon-root': {
      width: 16,
      flexShrink: 0,
      color: isDestructive ? 'error.main' : 'text.secondary',
      ...(isDestructive && {
        '& svg': { color: 'inherit' },
        '& svg, & svg *': { fill: 'currentColor' },
        '& svg [fill="none"]': { fill: 'none' }
      })
    }
  }
}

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

function MenuEntry({
  item,
  isExpanded,
  onOpen,
  onRest,
  onLeave,
  onPick
}: {
  item: MessageToolbarMenuItem
  isExpanded: boolean
  onOpen: (anchor: HTMLElement) => void
  onRest: (anchor: HTMLElement) => void
  onLeave: () => void
  onPick: (event: MouseEvent) => void
}): ReactElement {
  const isDense = useDense()
  return (
    <MenuItem
      aria-haspopup={item.submenu ? 'menu' : item['aria-haspopup']}
      aria-expanded={item.submenu ? isExpanded : undefined}
      data-testid={item['data-testid']}
      aria-disabled={isItemDisabled(item) ? true : undefined}
      onClick={event => {
        if (item.submenu) onOpen(event.currentTarget)
        else onPick(event.nativeEvent)
      }}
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
      sx={itemSx(item.isDestructive === true, isDense)}
    >
      <ItemContent item={item} />
    </MenuItem>
  )
}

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
  const isDense = useDense()
  const submenu = useSubmenu(items)
  const { shown } = submenu
  const content = shown ? items[shown.index]?.submenu : undefined

  return (
    <>
      <MenuList id={id} aria-label={label} dense sx={{ p: 0 }}>
        {items.flatMap((item, index) => [
          item.startsSection ? (
            <Divider
              key={`${item.label}-line`}
              component="li"
              sx={{ my: isDense ? 0.25 : 0.5 }}
            />
          ) : null,
          <MenuEntry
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
          onPick={(row, event) => {
            onClose()
            row.onClick(event)
          }}
        />
      ) : null}
    </>
  )
}

function menuPaper(
  hasHeader: boolean,
  isAbove: boolean
): { elevation: number; sx: SxProps<Theme> } {
  const gap = { [isAbove ? 'mb' : 'mt']: 0.5 }
  return hasHeader
    ? {
        elevation: 0,
        sx: {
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
        sx={theme => ({
          borderRadius: '20px',
          backgroundColor: theme.alpha(
            theme.vars.palette.background.paper,
            0.8
          ),
          backdropFilter: 'blur(8px)',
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
  id?: string
  label?: string
  anchor: HTMLElement | null
  point?: { top: number; left: number } | null
  isInstant?: boolean
  header?: ReactNode
  items: readonly MessageToolbarMenuItem[]
  onClose: () => void
  placement?: 'above' | 'below'
  align?: 'left' | 'right'
  disableRestoreFocus?: boolean
}): ReactElement | null {
  const isAbove = placement === 'above'
  const isOpen = anchor !== null || !!point
  const isBuilt = useOpenedOnce(isOpen)
  if (!isBuilt) return null
  return (
    <Popover
      anchorEl={anchor}
      anchorReference={point ? 'anchorPosition' : 'anchorEl'}
      anchorPosition={point ?? undefined}
      open={isOpen}
      onClose={onClose}
      transitionDuration={point || isInstant ? 0 : MENU_TIMEOUT}
      disableRestoreFocus={disableRestoreFocus}
      disableAutoFocus={header === undefined}
      {...menuOrigins(isAbove, align, !!point)}
      slotProps={{
        paper: menuPaper(header !== undefined, isAbove),
        transition: {
          easing: EASE_OUT,
          onEntering: (element: HTMLElement) => {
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
