// Local design system: a grid of emojis by category, for reactions and the
// composer, with a search field. One tab stop for the grid; the arrows move
// inside it (↓ from the search field enters it), Enter picks.
// Candidate for twake-ui.
import {
  memo,
  useCallback,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box, styled, Typography } from '@linagora/twake-mui'

import { hasCommandModifier } from '@/ds/commandModifier'
import { CAN_HOVER } from '@/ds/hover'

import { PICKER_SIZE } from './PickerPlaceholder'
import { SearchField } from '../SearchField/SearchField'

export interface EmojiCategory {
  label: string
  emojis: readonly string[]
}

export interface EmojiSearch {
  /** Names the field. */
  label: string
  /** Title of the emojis found. */
  resultsLabel: string
  /** Said when nothing matches. */
  emptyLabel: string
  find: (query: string) => readonly string[]
}

const COLUMNS = 9

const STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowLeft: -1,
  ArrowDown: COLUMNS,
  ArrowUp: -COLUMNS
}

// One class for every cell, made once: a native button, no ripple, no `sx`
// per cell. The picker draws thousands of them at each opening, and a MUI
// ButtonBase with its own `sx` cost a ripple element and a style
// serialisation per emoji (#1358)
const Cell = styled('button')(({ theme }) => ({
  width: 36,
  height: 36,
  padding: 0,
  border: 0,
  outline: 0,
  margin: 0,
  font: 'inherit',
  fontSize: 22,
  lineHeight: 1,
  color: 'inherit',
  background: 'none',
  cursor: 'pointer',
  // As ButtonBase: no grey flash on a tap, no glyph selected by a long press
  WebkitTapHighlightColor: 'transparent',
  userSelect: 'none',
  // The `borderRadius: 2` of `sx`: twice the radius of the theme
  borderRadius: Number(theme.shape.borderRadius) * 2,
  // A glyph the font draws wider than the cell is cut, never laid over the
  // next cell, whose clicks it would take; flags drawn as two letters
  // (Windows) are not offered at all (D514)
  overflow: 'hidden',
  // A ring the keyboard user sees on any background (WCAG 2.4.7, 1.4.11),
  // inside the cell: the scrolling list would cut it on its edges
  '&:focus-visible': {
    backgroundColor: theme.vars.palette.action.hover,
    outline: `2px solid ${theme.vars.palette.primary.main}`,
    outlineOffset: -2
  },
  [CAN_HOVER]: {
    '&:hover': { backgroundColor: theme.vars.palette.action.hover }
  }
}))

const EmojiButton = memo(function EmojiButton({
  emoji,
  position,
  active,
  label,
  register,
  onActive,
  onKey,
  onPick
}: {
  emoji: string
  position: number
  active: boolean
  label: string
  register: (position: number, element: HTMLButtonElement | null) => void
  onActive: (position: number) => void
  onKey: (event: KeyboardEvent, position: number) => void
  onPick: (emoji: string) => void
}): ReactElement {
  return (
    <Cell
      ref={element => {
        register(position, element)
      }}
      type="button"
      aria-label={label}
      tabIndex={active ? 0 : -1}
      data-testid="emoji"
      onFocus={() => {
        onActive(position)
      }}
      onKeyDown={event => {
        onKey(event, position)
      }}
      onClick={() => {
        onPick(emoji)
      }}
    >
      {emoji}
    </Cell>
  )
})

export function EmojiPicker({
  label,
  categories,
  labelFor,
  search,
  footer,
  onPick
}: {
  /** Names the picker for screen readers. */
  label: string
  categories: readonly EmojiCategory[]
  /** « React with 👍 », « Insert 👍 ». */
  labelFor: (emoji: string) => string
  /** Absent: no search field. */
  search?: EmojiSearch
  /** The tabs under the grid (D276). */
  footer?: ReactNode
  onPick: (emoji: string) => void
}): ReactElement {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const total = useRef(0)

  const shown: readonly EmojiCategory[] =
    search && query.trim() !== ''
      ? [{ label: search.resultsLabel, emojis: search.find(query) }]
      : categories
  const all = shown.flatMap(category => category.emojis)
  total.current = all.length

  const register = useCallback(
    (position: number, element: HTMLButtonElement | null) => {
      buttons.current[position] = element
    },
    []
  )
  const move = useCallback((event: KeyboardEvent, index: number): void => {
    const step = STEPS[event.key]
    // A modified arrow is a shortcut of the page, not a step of the grid
    if (step === undefined || hasCommandModifier(event)) return
    event.preventDefault()
    const next = Math.min(total.current - 1, Math.max(0, index + step))
    setActive(next)
    buttons.current[next]?.focus()
  }, [])
  // Latest callback without breaking the memo of the buttons
  const pick = useRef(onPick)
  pick.current = onPick
  const pickStable = useCallback((emoji: string) => {
    pick.current(emoji)
  }, [])

  let index = -1
  return (
    <Box
      role="group"
      aria-label={label}
      data-testid="emoji-picker"
      sx={{
        ...PICKER_SIZE,
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {search ? (
        <Box sx={{ pb: 1 }}>
          <SearchField
            size="small"
            autoFocus
            placeholder={search.label}
            value={query}
            data-testid="emoji-search"
            onChange={event => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onKeyDown={event => {
              if (
                event.key !== 'ArrowDown' ||
                hasCommandModifier(event) ||
                all.length === 0
              )
                return
              event.preventDefault()
              buttons.current[0]?.focus()
            }}
          />
        </Box>
      ) : null}
      {/* A short window (a frame of Twake Space) shrinks the list: the popover
          keeps inside the screen. A fixed height: the popover is placed once,
          when it opens, and would not follow the set loaded after it */}
      <Box
        sx={{
          flex: 1,
          minHeight: 72,
          overflowY: 'auto'
        }}
      >
        {search && query.trim() !== '' && all.length === 0 ? (
          <Typography
            color="text.secondary"
            sx={{ p: 2 }}
            data-testid="emoji-empty"
          >
            {search.emptyLabel}
          </Typography>
        ) : null}
        {shown.map(category =>
          category.emojis.length === 0 ? null : (
            <Box
              key={category.label}
              role="group"
              aria-label={category.label}
              // Off screen groups are not drawn until scrolled to
              sx={{
                contentVisibility: 'auto',
                containIntrinsicSize: 'auto 200px'
              }}
            >
              <Typography
                variant="caption"
                color="text.secondary"
                component="div"
                sx={{ px: 0.5, pt: 0.5 }}
              >
                {category.label}
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${String(COLUMNS)}, 36px)`,
                  justifyContent: 'center'
                }}
              >
                {category.emojis.map(emoji => {
                  index += 1
                  return (
                    <EmojiButton
                      key={emoji}
                      emoji={emoji}
                      position={index}
                      active={index === active}
                      label={labelFor(emoji)}
                      register={register}
                      onActive={setActive}
                      onKey={move}
                      onPick={pickStable}
                    />
                  )
                })}
              </Box>
            </Box>
          )
        )}
      </Box>
      {footer}
    </Box>
  )
}
