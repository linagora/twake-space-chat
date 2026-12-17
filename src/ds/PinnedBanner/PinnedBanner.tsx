import { useState, type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, Menu, keyframes } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'
import { EASE_OUT, arriving } from '@/ds/motion'
import { tabularNums } from '@/ds/text'

import { useWheelStep } from './useWheelStep'

const MAX_SEGMENTS = 4
const ARRIVE_PX = 8
const ARRIVE_MS = 180

export const windowStart = (index: number): number =>
  Math.max(0, index - (MAX_SEGMENTS - 1))

export function PinnedBanner({
  title,
  counter,
  text,
  spokenText,
  count,
  index,
  lineKey,
  arriveWay,
  slideWay,
  onClick,
  onStep,
  action,
  menu,
  'data-testid': testId
}: {
  title: string
  counter?: { text: string; spoken: string }
  text: ReactNode
  spokenText: string
  count: number
  index: number
  lineKey: string
  arriveWay?: 1 | -1
  slideWay?: 1 | -1
  onClick: () => void
  onStep?: (delta: 1 | -1) => void
  action?: ReactNode
  menu?: {
    isOpen: boolean
    onClose: () => void
    label: string
    content: ReactNode
  }
  'data-testid'?: string
}): ReactElement {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const onWheel = useWheelStep(onStep)
  return (
    <Box
      onWheel={onWheel}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 2,
        py: 0.5,
        borderBottom: 1,
        borderColor: 'divider',
        backgroundColor: 'background.paper'
      }}
    >
      <ButtonBase
        ref={setAnchor}
        onClick={onClick}
        aria-label={[title, counter?.spoken, spokenText]
          .filter(Boolean)
          .join(', ')}
        data-testid={testId}
        {...(menu
          ? { 'aria-haspopup': 'menu' as const, 'aria-expanded': menu.isOpen }
          : {})}
        sx={{
          minWidth: 0,
          maxWidth: '100%',
          px: 1,
          py: 0.25,
          gap: 1.5,
          borderRadius: '12px',
          textAlign: 'start',
          [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } },
          '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main' }
        }}
      >
        <Segments count={count} index={index} slideWay={slideWay} />
        <Box sx={{ minWidth: 0, typography: 'body2' }}>
          <Box sx={{ display: 'flex', gap: 0.75 }}>
            <Box sx={{ fontWeight: 500, color: 'primary.main' }}>{title}</Box>
            {counter ? (
              <Box sx={{ color: 'text.secondary' }}>{counter.text}</Box>
            ) : null}
          </Box>
          <Box sx={{ overflow: 'hidden' }}>
            <Box
              key={lineKey}
              dir="auto"
              sx={{
                color: 'text.primary',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                ...(arriveWay
                  ? arriving(
                      `translateY(${String(arriveWay * ARRIVE_PX)}px)`,
                      ARRIVE_MS
                    )
                  : {})
              }}
            >
              {text}
            </Box>
          </Box>
        </Box>
      </ButtonBase>
      {action ? <Box sx={{ ml: 'auto', flexShrink: 0 }}>{action}</Box> : null}
      {menu ? (
        <Menu
          anchorEl={anchor}
          open={menu.isOpen && anchor !== null}
          onClose={menu.onClose}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          slotProps={{
            paper: { sx: { width: 340, maxWidth: 'calc(100% - 32px)' } },
            list: {
              'aria-label': menu.label,
              sx: {
                pt: 0,
                '& .MuiListSubheader-root': { backgroundColor: 'transparent' },
                '& .MuiListItemIcon-root': {
                  width: 36,
                  flexShrink: 0,
                  ...tabularNums
                }
              }
            }
          }}
        >
          {menu.content}
        </Menu>
      ) : null}
    </Box>
  )
}

export function PinnedBannerPlaceholder(): ReactElement {
  return (
    <Box
      aria-hidden
      data-testid="pinned-banner"
      sx={{
        px: 2,
        py: 0.5,
        borderBottom: 1,
        borderColor: 'divider',
        backgroundColor: 'background.paper'
      }}
    >
      <Box sx={{ px: 1, py: 0.25, typography: 'body2' }}>
        <Box>&nbsp;</Box>
        <Box>&nbsp;</Box>
      </Box>
    </Box>
  )
}

function Segments({
  count,
  index,
  slideWay
}: {
  count: number
  index: number
  slideWay?: 1 | -1
}): ReactElement {
  const first = windowStart(index)
  return (
    <Box
      aria-hidden
      sx={{
        width: 3,
        flexShrink: 0,
        alignSelf: 'stretch',
        overflow: 'hidden'
      }}
    >
      <Box
        key={first}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: '2px',
          height: '100%',
          ...(slideWay && {
            animation: `${keyframes({ from: { transform: `translateY(${String(slideWay * 25)}%)` } })} ${String(ARRIVE_MS)}ms ${EASE_OUT} backwards`
          })
        }}
      >
        {Array.from({ length: Math.min(count, MAX_SEGMENTS) }, (_, offset) => {
          const isActive = first + offset === index
          return (
            <Box
              key={first + offset}
              data-testid="pinned-segment"
              aria-current={isActive || undefined}
              sx={{
                flex: 1,
                borderRadius: '2px',
                bgcolor: 'primary.main',
                opacity: isActive ? 1 : 0.3,
                transition: `opacity 150ms ${EASE_OUT}`
              }}
            />
          )
        })}
      </Box>
    </Box>
  )
}
