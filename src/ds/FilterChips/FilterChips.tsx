import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  type ReactElement
} from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Chip, useTheme } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { CANNOT_HOVER } from '@/ds/hover'
import { ChevronLeft, ChevronRight, MoreVert } from '@/ds/icons'
import { prefersReducedMotion } from '@/ds/motion'
import { rem } from '@/ds/rem'

export interface FilterChipOption<T extends string> {
  value: T
  label: string
  color?: string
  onContextMenu?: (anchor: HTMLElement, isContext: boolean) => void
  'data-testid'?: string
}

const DRAG_PX = 4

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
      if (event.buttons === 0) {
        start.current = null
        return
      }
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
    onClickCapture: event => {
      if (isDragging.current) event.stopPropagation()
      isDragging.current = false
    }
  }
}

const FADE_PX = 32

function useOverflowEdges(
  row: RefObject<HTMLElement | null>,
  watch: unknown
): { hasLeft: boolean; hasRight: boolean } {
  const [edges, setEdges] = useState({ hasLeft: false, hasRight: false })
  useEffect(() => {
    const el = row.current
    if (!el) return
    const update = (): void => {
      const next = {
        hasLeft: el.scrollLeft > 1,
        hasRight: el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      }
      setEdges(prev =>
        prev.hasLeft === next.hasLeft && prev.hasRight === next.hasRight
          ? prev
          : next
      )
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [row, watch])
  return edges
}

export function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
  scrollLabels,
  'data-testid': testId
}: {
  label: string
  options: readonly FilterChipOption<T>[]
  value: T | null
  onChange: (value: T) => void
  scrollLabels?: { more: string; back: string }
  'data-testid'?: string
}): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  const drag = useDragScroll()
  const height = useDense() ? 28 : 32
  const row = useRef<HTMLDivElement>(null)
  const { hasLeft, hasRight } = useOverflowEdges(row, options.length)
  useEffect(() => {
    const chip: Partial<Element> | null | undefined =
      row.current?.querySelector('[aria-pressed="true"]')
    chip?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [value])
  const scrollBy = (sign: 1 | -1): void => {
    const el: Partial<HTMLElement> | null = row.current
    el?.scrollBy?.({
      left: sign * (el.clientWidth ?? 0) * 0.7,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth'
    })
  }
  const arrow = (side: 'left' | 'right'): ReactElement | null =>
    scrollLabels && (side === 'left' ? hasLeft : hasRight) ? (
      <Box
        sx={{
          position: 'absolute',
          top: '50%',
          transform: 'translateY(-50%)',
          [side]: 4
        }}
      >
        <IconAction
          size="small"
          label={side === 'left' ? scrollLabels.back : scrollLabels.more}
          data-testid={`${testId ?? 'filter'}-${side === 'left' ? 'back' : 'more'}`}
          onClick={() => {
            scrollBy(side === 'left' ? -1 : 1)
          }}
          sx={{
            width: 28,
            height: 28,
            backgroundColor: theme.vars.palette.background.paper
          }}
        >
          <Icon icon={side === 'left' ? ChevronLeft : ChevronRight} size={16} />
        </IconAction>
      </Box>
    ) : null
  return (
    <Box sx={{ position: 'relative', flexShrink: 0 }}>
      <Box
        ref={row}
        role="group"
        aria-label={label}
        data-testid={testId}
        {...drag}
        sx={{
          display: 'flex',
          overflowX: 'auto',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
          gap: '6px',
          px: 2,
          py: height === 28 ? 0.5 : 1,
          ...((hasLeft || hasRight) && {
            maskImage: `linear-gradient(to right, ${hasLeft ? 'transparent' : '#000'} 0, #000 ${String(FADE_PX)}px, #000 calc(100% - ${String(FADE_PX)}px), ${hasRight ? 'transparent' : '#000'} 100%)`
          })
        }}
      >
        {options.map(option => (
          <Chip
            key={option.value}
            label={option.label}
            icon={
              option.color ? (
                <Box
                  component="span"
                  aria-hidden
                  sx={{
                    width: 8,
                    height: 8,
                    flexShrink: 0,
                    borderRadius: '50%',
                    backgroundColor: option.color,
                    '&&': { ml: 1.25, mr: -0.75 }
                  }}
                />
              ) : undefined
            }
            clickable
            variant={option.value === value ? 'filled' : 'outlined'}
            aria-pressed={option.value === value}
            sx={{
              height,
              flexShrink: 0,
              maxWidth: 240,
              '&&': { borderRadius: '100px' },
              fontSize: rem(12),
              fontWeight: 500,
              letterSpacing: '0.5px',
              color: 'text.primary',
              border: '1px solid',
              borderColor: 'divider',
              '& .MuiChip-label': { px: 1.5 },
              '&.MuiChip-clickable:hover': {
                [CANNOT_HOVER]: { backgroundColor: 'transparent' }
              },
              ...(option.value === value && {
                borderColor: 'transparent',
                color: 'primary.dark',
                '[data-theme="dark"] &': { color: 'text.primary' },
                backgroundColor: theme =>
                  theme.alpha(palette.primary.main, 0.16),
                '&.MuiChip-clickable:hover': {
                  backgroundColor: theme =>
                    theme.alpha(palette.primary.main, 0.24),
                  [CANNOT_HOVER]: {
                    backgroundColor: theme =>
                      theme.alpha(palette.primary.main, 0.16)
                  }
                }
              })
            }}
            data-testid={
              option['data-testid'] ?? `${testId ?? 'filter'}-${option.value}`
            }
            onClick={() => {
              onChange(option.value)
            }}
            onDelete={
              option.onContextMenu && option.value === value
                ? (event: MouseEvent<HTMLElement>) => {
                    const chip = event.currentTarget.closest('.MuiChip-root')
                    if (chip instanceof HTMLElement)
                      option.onContextMenu?.(chip, false)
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
                    option.onContextMenu?.(event.currentTarget, true)
                  }
                : undefined
            }
          />
        ))}
      </Box>
      {arrow('left')}
      {arrow('right')}
    </Box>
  )
}
