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

import { Box, ButtonBase, Typography } from '@linagora/twake-mui'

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
    <ButtonBase
      ref={element => {
        register(position, element)
      }}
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
      sx={{
        width: 36,
        height: 36,
        fontSize: 22,
        borderRadius: 2,
        '&:hover, &.Mui-focusVisible': {
          backgroundColor: 'action.hover'
        }
      }}
    >
      {emoji}
    </ButtonBase>
  )
})

export function EmojiPicker({
  label,
  categories,
  labelFor,
  nameOf,
  search,
  footer,
  onPick
}: {
  /** Names the picker for screen readers. */
  label: string
  categories: readonly EmojiCategory[]
  /** « React with 👍 », « Insert 👍 ». */
  labelFor: (emoji: string) => string
  /** The name shown under the grid for the emoji in focus. */
  nameOf?: (emoji: string) => string | undefined
  /** Absent: no search field. */
  search?: EmojiSearch
  /** The tabs under the grid (Dxxx). */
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
    if (step === undefined) return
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
  const focused = all[active]
  const focusedName = focused === undefined ? undefined : nameOf?.(focused)
  return (
    <Box
      role="group"
      aria-label={label}
      data-testid="emoji-picker"
      sx={{
        p: 1,
        // 352 × 552 (Dxxx), inside the window of a short frame
        width: 352,
        height: 'min(552px, calc(100dvh - 32px))',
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
              if (event.key !== 'ArrowDown' || all.length === 0) return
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
      {nameOf ? (
        <Typography
          variant="caption"
          color="text.secondary"
          component="div"
          noWrap
          sx={{ px: 0.5, pt: 0.5, minHeight: 20 }}
          data-testid="emoji-name"
        >
          {focusedName}
        </Typography>
      ) : null}
      {footer}
    </Box>
  )
}
