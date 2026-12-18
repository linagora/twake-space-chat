import { type ReactElement, type ReactNode, useRef, useState } from 'react'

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
  useGlide,
  useWindowDrag,
  type CallWindowRect,
  type WindowDragCallbacks
} from './windowDrag'
import { IconAction } from '../IconAction/IconAction'

export interface CallWindowMark {
  x: number
  y: number
  width: number
  height: number
}

export interface CallWindowAction {
  id: string
  label: string
  icon: ReactNode | CallWindowMark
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
  menuLabel: string
  menuIcon: ReactNode
  actions: readonly CallWindowAction[]
  rect: CallWindowRect
  children: ReactNode
  clearBody?: boolean
  'data-testid'?: string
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
  clearBody = false,
  'data-testid': testId
}: CallWindowProps): ReactElement {
  const theme = useTheme()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const glideFrom = useRef<CallWindowRect | null>(null)
  const { box, dragging } = useWindowDrag({
    rect,
    onDrag,
    onDone: (kind, next) => {
      glideFrom.current = null
      onDone(kind, next)
    }
  })
  useGlide(box, rect, glideFrom)

  return (
    <Box
      ref={box}
      role="dialog"
      aria-label={title}
      data-testid={testId}
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height
      }}
      sx={{
        position: 'fixed',
        zIndex: theme.zIndex.drawer + 2,
        borderRadius: 3,
        boxShadow: 8,
        backgroundColor: clearBody ? 'transparent' : theme.palette.grey[900],
        pointerEvents: clearBody ? 'none' : undefined,
        color: theme.palette.common.white
      }}
    >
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
            onPointerDown={event => {
              event.stopPropagation()
            }}
            onClick={event => {
              setAnchor(event.currentTarget)
            }}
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
              glideFrom.current = rect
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
