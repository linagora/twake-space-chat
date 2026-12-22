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

export interface MessageToolbarSubmenuRow {
  key: string
  label: string
  secondary?: string
  avatar?: ReactNode
  trailing?: ReactNode
  onClick: (event: MouseEvent) => void
  submenu?: MessageToolbarSubmenu
  'data-testid'?: string
}

export interface MessageToolbarSubmenu {
  label: string
  rows: readonly MessageToolbarSubmenuRow[]
  trailing?: ReactNode
}

const SUBMENU_HOVER_DELAY = 300

interface OpenSubmenu {
  index: number
  anchor: HTMLElement
  isFocused: boolean
}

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
  isFocused: boolean
  onEnter: () => void
  onLeave: () => void
  onBack: () => void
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
      popperOptions={{ strategy: 'fixed' }}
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
          key={submenu.label}
          aria-label={submenu.label}
          autoFocusItem={isFocused}
          dense
          sx={{ p: 0 }}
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

export function useSubmenu(
  items: readonly { submenu?: MessageToolbarSubmenu }[]
): {
  shown: OpenSubmenu | null
  ref: RefObject<HTMLDivElement | null>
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
