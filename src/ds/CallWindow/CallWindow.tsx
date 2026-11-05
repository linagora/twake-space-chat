// Local design system: the window a call floats in (D571). Dragged by its
// bar and resized by its edges, freely, up to the edges of the screen; its one
// button opens a menu that does the same without dragging (WCAG 2.5.7).
// Candidate for twake-ui.
import {
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  useRef,
  useState
} from 'react'

import {
  Alert,
  Box,
  Button,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Typography,
  useTheme
} from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'

export interface CallWindowRect {
  x: number
  y: number
  width: number
  height: number
}

/** The side or corner that a resize pulls. */
export type CallWindowEdge = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

/** A part of a small window, in fractions, to draw where an action leads. */
export interface CallWindowMark {
  x: number
  y: number
  width: number
  height: number
}

export interface CallWindowAction {
  id: string
  label: string
  /** Its own picture, or the part of the window it stands for. */
  icon: ReactNode | CallWindowMark
  /** A line above it: the actions of another kind. */
  startsGroup?: boolean
  onClick: () => void
}

const CORNER = 14
const SIDE = 6
const EDGES: { edge: CallWindowEdge; place: object }[] = [
  { edge: 'n', place: { top: 0, left: CORNER, right: CORNER, height: SIDE } },
  {
    edge: 's',
    place: { bottom: 0, left: CORNER, right: CORNER, height: SIDE }
  },
  { edge: 'w', place: { left: 0, top: CORNER, bottom: CORNER, width: SIDE } },
  { edge: 'e', place: { right: 0, top: CORNER, bottom: CORNER, width: SIDE } },
  { edge: 'nw', place: { top: 0, left: 0, width: CORNER, height: CORNER } },
  { edge: 'ne', place: { top: 0, right: 0, width: CORNER, height: CORNER } },
  { edge: 'sw', place: { bottom: 0, left: 0, width: CORNER, height: CORNER } },
  { edge: 'se', place: { bottom: 0, right: 0, width: CORNER, height: CORNER } }
]

const isMark = (icon: CallWindowAction['icon']): icon is CallWindowMark =>
  typeof icon === 'object' && icon !== null && 'width' in icon

function MarkPicture({ mark }: { mark: CallWindowMark }): ReactElement {
  return (
    <Box
      aria-hidden
      sx={{
        position: 'relative',
        width: 24,
        height: 18,
        border: 1.5,
        borderColor: 'currentColor',
        borderRadius: 0.5
      }}
    >
      <Box
        sx={{
          position: 'absolute',
          left: `${String(mark.x * 100)}%`,
          top: `${String(mark.y * 100)}%`,
          width: `${String(mark.width * 100)}%`,
          height: `${String(mark.height * 100)}%`,
          backgroundColor: 'currentColor'
        }}
      />
    </Box>
  )
}

export function CallWindow({
  title,
  menuLabel,
  menuIcon,
  actions,
  rect,
  onDrag,
  onDone,
  children,
  'data-testid': testId
}: {
  title: string
  /** The name of the one button of the bar. */
  menuLabel: string
  menuIcon: ReactNode
  actions: readonly CallWindowAction[]
  rect: CallWindowRect
  /**
   * While the pointer drags: how far from where the press took the window,
   * by its bar (no edge) or an edge.
   */
  onDrag: (drag: {
    from: CallWindowRect
    edge: CallWindowEdge | null
    dx: number
    dy: number
  }) => void
  /** The pointer let go, after a move or a resize. */
  onDone: (kind: 'moved' | 'resized') => void
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  const theme = useTheme()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const press = useRef<{
    x: number
    y: number
    rect: CallWindowRect
    hasMoved: boolean
  } | null>(null)

  /** Dragging the bar (no edge) or an edge, whichever element it is pressed on. */
  const dragging = (
    edge: CallWindowEdge | null
  ): {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void
    onPointerMove: (event: PointerEvent<HTMLElement>) => void
    onPointerUp: () => void
    onPointerCancel: () => void
  } => {
    const release = (): void => {
      const done = press.current
      press.current = null
      if (done?.hasMoved) onDone(edge ? 'resized' : 'moved')
    }
    return {
      onPointerDown: event => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        press.current = {
          x: event.clientX,
          y: event.clientY,
          rect,
          hasMoved: false
        }
      },
      onPointerMove: event => {
        const from = press.current
        if (!from) return
        from.hasMoved = true
        onDrag({
          from: from.rect,
          edge,
          dx: event.clientX - from.x,
          dy: event.clientY - from.y
        })
      },
      onPointerUp: release,
      onPointerCancel: release
    }
  }

  return (
    <Box
      role="dialog"
      aria-label={title}
      data-testid={testId}
      // Not in sx: it changes at each move of the pointer
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height
      }}
      sx={{
        position: 'fixed',
        // Over the windows of the threads and the corner player, under the
        // menus and dialogs
        zIndex: theme.zIndex.drawer + 2,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 3,
        overflow: 'hidden',
        boxShadow: 8,
        backgroundColor: theme.palette.grey[900],
        color: theme.palette.common.white
      }}
    >
      <Box
        data-testid="call-window-bar"
        {...dragging(null)}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          pl: 2,
          pr: 1.5,
          py: 0.5,
          cursor: 'move',
          userSelect: 'none',
          touchAction: 'none'
        }}
      >
        <Typography variant="subtitle2" noWrap sx={{ flex: 1, minWidth: 0 }}>
          {title}
        </Typography>
        <IconAction
          label={menuLabel}
          aria-haspopup="menu"
          aria-expanded={anchor !== null}
          data-testid="call-window-menu"
          size="small"
          // The press of the button drags nothing
          onPointerDown={event => {
            event.stopPropagation()
          }}
          onClick={event => {
            setAnchor(event.currentTarget)
          }}
          sx={{ color: 'inherit' }}
        >
          {menuIcon}
        </IconAction>
      </Box>
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>{children}</Box>
      {EDGES.map(({ edge, place }) => (
        <Box
          key={edge}
          aria-hidden
          data-testid={`call-window-edge-${edge}`}
          {...dragging(edge)}
          sx={{
            position: 'absolute',
            ...place,
            cursor: `${edge}-resize`,
            touchAction: 'none'
          }}
        />
      ))}
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => {
          setAnchor(null)
        }}
      >
        {actions.flatMap(action => [
          ...(action.startsGroup
            ? [<Divider key={`${action.id}-line`} component="li" />]
            : []),
          <MenuItem
            key={action.id}
            data-testid={`call-window-${action.id}`}
            onClick={() => {
              setAnchor(null)
              action.onClick()
            }}
          >
            <ListItemIcon>
              {isMark(action.icon) ? (
                <MarkPicture mark={action.icon} />
              ) : (
                action.icon
              )}
            </ListItemIcon>
            <ListItemText>{action.label}</ListItemText>
          </MenuItem>
        ])}
      </Menu>
    </Box>
  )
}

/** The call on a phone: a band, a press away from the call. */
export function CallBand({
  label,
  actionLabel,
  icon,
  onClick
}: {
  label: string
  actionLabel: string
  icon: ReactNode
  onClick: () => void
}): ReactElement {
  return (
    <Alert
      severity="success"
      role="status"
      square
      icon={icon}
      data-testid="call-band"
      onClick={onClick}
      sx={{ cursor: 'pointer' }}
      action={
        <Button color="inherit" data-testid="call-band-expand">
          {actionLabel}
        </Button>
      }
    >
      {label}
    </Alert>
  )
}
