// Local design system: the window a call floats in (D571). Dragged by its
// bar and resized by its edges, freely, up to the edges of the screen; its one
// button opens a menu that does the same without dragging (WCAG 2.5.7). Its
// bands stand in for it on a phone, and while the call is out of the tab.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode, useState } from 'react'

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

import {
  COARSE_EDGES,
  EDGES,
  FINE_EDGES,
  useWindowDrag,
  type CallWindowRect,
  type WindowDragCallbacks
} from './windowDrag'
import { IconAction } from '../IconAction/IconAction'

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

interface CallWindowProps extends WindowDragCallbacks {
  title: string
  /** The name of the one button of the bar. */
  menuLabel: string
  menuIcon: ReactNode
  actions: readonly CallWindowAction[]
  rect: CallWindowRect
  children: ReactNode
  /**
   * The call is drawn by an element outside the window (D657), laid under it:
   * the root and the body let it show and take the clicks; the bar, the edges
   * and the menu stay the window's.
   */
  clearBody?: boolean
  'data-testid'?: string
}

/**
 * The window a call floats in (D571): a bar to drag, eight edges to resize,
 * one button for its menu.
 *
 * How it works: the pointer is captured on the pressed part; at each move
 * `onDrag` answers where the window goes and `showAt` writes it to the DOM
 * through a ref, so React draws nothing during the drag (D629). On release
 * `onDone` hands the last rect to the parent, which commits it as `rect`.
 *
 * Used by: FloatingCall (`CallInWindow`).
 */
export function CallWindow({
  title,
  menuLabel,
  menuIcon,
  actions,
  rect,
  onDrag,
  onDone,
  children,
  clearBody = false,
  'data-testid': testId
}: CallWindowProps): ReactElement {
  const theme = useTheme()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const { box, dragging } = useWindowDrag({ rect, onDrag, onDone })

  return (
    <Box
      ref={box}
      role="dialog"
      aria-label={title}
      data-testid={testId}
      // Not in sx: it changes with each drag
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
        borderRadius: 3,
        boxShadow: 8,
        backgroundColor: clearBody ? 'transparent' : theme.palette.grey[900],
        pointerEvents: clearBody ? 'none' : undefined,
        color: theme.palette.common.white
      }}
    >
      {/* The clip of the corners, inside: the edges of a finger reach past
          the window */}
      <Box
        sx={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 'inherit',
          overflow: 'hidden'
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
            touchAction: 'none',
            // The root is dark only without a frame under it
            backgroundColor: clearBody ? theme.palette.grey[900] : undefined,
            pointerEvents: 'auto'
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
            // Over the larger edges of a finger: they never take its press
            sx={{ color: 'inherit', position: 'relative', zIndex: 1 }}
          >
            {menuIcon}
          </IconAction>
        </Box>
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            pointerEvents: clearBody ? 'none' : undefined
          }}
        >
          {children}
        </Box>
      </Box>
      {EDGES.map(edge => (
        <Box
          key={edge}
          aria-hidden
          data-testid={`call-window-edge-${edge}`}
          {...dragging(edge)}
          sx={{
            position: 'absolute',
            ...FINE_EDGES[edge],
            '@media (pointer: coarse)': COARSE_EDGES[edge],
            cursor: `${edge}-resize`,
            touchAction: 'none',
            pointerEvents: 'auto'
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

/**
 * The call while it shows out of the tab (D618): a band that says so, with
 * the way back and the hang up, so the call is never out of reach.
 *
 * How it works: a status `Alert` of the theme, two controls in its action
 * slot; the band itself does nothing on a click, unlike `CallBand`.
 *
 * Used by: PipCall.
 */
export function CallOutBand({
  label,
  icon,
  backLabel,
  onBack,
  leaveLabel,
  leaveIcon,
  onLeave
}: {
  label: string
  icon: ReactNode
  backLabel: string
  onBack: () => void
  leaveLabel: string
  leaveIcon: ReactNode
  onLeave: () => void
}): ReactElement {
  return (
    <Alert
      severity="info"
      role="status"
      square
      icon={icon}
      data-testid="call-popped-out"
      action={
        <>
          <Button
            color="inherit"
            data-testid="call-bring-back"
            onClick={onBack}
          >
            {backLabel}
          </Button>
          <IconAction
            label={leaveLabel}
            color="error"
            data-testid="call-out-leave"
            onClick={onLeave}
          >
            {leaveIcon}
          </IconAction>
        </>
      }
    >
      {label}
    </Alert>
  )
}
