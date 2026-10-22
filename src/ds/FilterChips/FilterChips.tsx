// Local design system: a row of quick filters, one chosen at a time (All,
// Unread, Favourites...), as WhatsApp shows them above the conversations.
// Candidate for twake-ui.
import {
  useRef,
  type MouseEvent,
  type PointerEvent,
  type ReactElement
} from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Chip, useTheme } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { MoreVert } from '@/ds/icons'
import { rem } from '@/ds/rem'

export interface FilterChipOption<T extends string> {
  value: T
  label: string
  /** The press of the right button or the menu key on the chip. */
  onContextMenu?: (anchor: HTMLElement) => void
}

/** Pixels the mouse moves before a press becomes a drag of the row. */
const DRAG_PX = 4

/** Scrolls a row by dragging it with the mouse; touch scrolls natively. */
function useDragScroll(): {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerMove: (event: PointerEvent<HTMLElement>) => void
  onPointerUp: () => void
  onClickCapture: (event: { stopPropagation: () => void }) => void
} {
  const start = useRef<{ x: number; left: number } | null>(null)
  const isDragging = useRef(false)
  return {
    onPointerDown: event => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return
      start.current = { x: event.clientX, left: event.currentTarget.scrollLeft }
      isDragging.current = false
    },
    onPointerMove: event => {
      if (!start.current) return
      const moved = event.clientX - start.current.x
      if (!isDragging.current && Math.abs(moved) < DRAG_PX) return
      if (!isDragging.current) {
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      isDragging.current = true
      event.currentTarget.scrollLeft = start.current.left - moved
    },
    onPointerUp: () => {
      start.current = null
    },
    // A drag ending on a chip is no click on it
    onClickCapture: event => {
      if (isDragging.current) event.stopPropagation()
      isDragging.current = false
    }
  }
}

export function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
  create,
  'data-testid': testId
}: {
  /** Names the group for screen readers. */
  label: string
  options: readonly FilterChipOption<T>[]
  value: T
  onChange: (value: T) => void
  /** A round chip, icon only, left of the first one (« new folder »). */
  create?: { label: string; icon: ReactElement; onClick: () => void }
  'data-testid'?: string
}): ReactElement {
  const palette = useTheme().vars.palette
  const drag = useDragScroll()
  const height = useDense() ? 28 : 32
  return (
    <Box
      role="group"
      aria-label={label}
      data-testid={testId}
      {...drag}
      // One line, scrolled by dragging it: never a scroll bar under the chips
      sx={{
        display: 'flex',
        overflowX: 'auto',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
        gap: '6px',
        px: 2,
        py: height === 28 ? 0.5 : 1,
        flexShrink: 0
      }}
    >
      {create ? (
        <Chip
          icon={create.icon}
          aria-label={create.label}
          clickable
          variant="outlined"
          sx={{
            height,
            width: height,
            flexShrink: 0,
            '&&': { borderRadius: '50%' },
            color: 'primary.main',
            borderColor: 'divider',
            '& .MuiChip-label': { display: 'none' },
            '& .MuiChip-icon': { m: 0, color: 'inherit' }
          }}
          data-testid={`${testId ?? 'filter'}-create`}
          onClick={create.onClick}
        />
      ) : null}
      {options.map(option => (
        <Chip
          key={option.value}
          label={option.label}
          clickable
          variant={option.value === value ? 'filled' : 'outlined'}
          aria-pressed={option.value === value}
          // The « chip » of Library Twake (232:14205): a pill of 32 px with a
          // line around, 12 px medium; the chosen one filled light blue, its
          // text the blue for text of the theme (AA)
          sx={{
            height,
            flexShrink: 0,
            // The theme rounds every chip by 12 px with two classes
            '&&': { borderRadius: '100px' },
            fontSize: rem(12),
            fontWeight: 500,
            letterSpacing: '0.5px',
            color: 'text.primary',
            borderColor: 'divider',
            '& .MuiChip-label': { px: 1.5 },
            ...(option.value === value && {
              color: 'primary.dark',
              // The light blue of the dark scheme falls under AA on its tint
              '[data-theme="dark"] &': { color: 'text.primary' },
              backgroundColor: theme => theme.alpha(palette.primary.main, 0.16),
              '&:hover': {
                backgroundColor: theme =>
                  theme.alpha(palette.primary.main, 0.24)
              }
            })
          }}
          data-testid={`${testId ?? 'filter'}-${option.value}`}
          onClick={() => {
            onChange(option.value)
          }}
          // The « ⋮ » of the chosen chip (Library Twake, Folders): inside the
          // chip, so not a button of its own; the menu key and the right
          // click reach the same menu
          onDelete={
            option.onContextMenu && option.value === value
              ? (event: MouseEvent<HTMLElement>) => {
                  const chip = event.currentTarget.closest('.MuiChip-root')
                  if (chip instanceof HTMLElement) option.onContextMenu?.(chip)
                }
              : undefined
          }
          deleteIcon={
            <Box
              component="span"
              data-testid={`${testId ?? 'filter'}-menu`}
              aria-hidden
              sx={{ display: 'inline-flex', mr: '6px', ml: '-4px' }}
            >
              <Icon icon={MoreVert} size={16} />
            </Box>
          }
          onContextMenu={
            option.onContextMenu
              ? event => {
                  event.preventDefault()
                  option.onContextMenu?.(event.currentTarget)
                }
              : undefined
          }
        />
      ))}
    </Box>
  )
}
