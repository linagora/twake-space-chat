// Local design system: a grid of emojis by category, for reactions and the
// composer. One tab stop; the arrows move inside the grid, Enter picks.
// Candidate for twake-ui.
import { useRef, useState, type KeyboardEvent, type ReactElement } from 'react'

import { Box, ButtonBase, Tooltip, Typography } from '@linagora/twake-mui'

export interface EmojiCategory {
  label: string
  emojis: readonly string[]
}

const COLUMNS = 8

export function EmojiPicker({
  label,
  categories,
  labelFor,
  onPick
}: {
  /** Names the picker for screen readers. */
  label: string
  categories: readonly EmojiCategory[]
  /** « React with 👍 », « Insert 👍 ». */
  labelFor: (emoji: string) => string
  onPick: (emoji: string) => void
}): ReactElement {
  const all = categories.flatMap(category => category.emojis)
  const [active, setActive] = useState(0)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  const move = (event: KeyboardEvent, index: number): void => {
    const steps: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: COLUMNS,
      ArrowUp: -COLUMNS
    }
    const step = steps[event.key]
    if (step === undefined) return
    event.preventDefault()
    const next = Math.min(all.length - 1, Math.max(0, index + step))
    setActive(next)
    buttons.current[next]?.focus()
  }

  let index = -1
  return (
    <Box
      role="group"
      aria-label={label}
      data-testid="emoji-picker"
      sx={{ p: 1, width: COLUMNS * 36 + 16, maxHeight: 320, overflowY: 'auto' }}
    >
      {categories.map(category => (
        <Box key={category.label} role="group" aria-label={category.label}>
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
              gridTemplateColumns: `repeat(${String(COLUMNS)}, 36px)`
            }}
          >
            {category.emojis.map(emoji => {
              index += 1
              const position = index
              return (
                <Tooltip
                  key={emoji}
                  title={labelFor(emoji)}
                  describeChild
                  // No fade: half-faded, it fails the contrast (AA)
                  slotProps={{ transition: { timeout: 0 } }}
                >
                  <ButtonBase
                    ref={element => {
                      buttons.current[position] = element
                    }}
                    aria-label={labelFor(emoji)}
                    tabIndex={position === active ? 0 : -1}
                    data-testid="emoji"
                    onFocus={() => {
                      setActive(position)
                    }}
                    onKeyDown={event => {
                      move(event, position)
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
                </Tooltip>
              )
            })}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
