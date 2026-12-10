// The list over the field that offers people, commands or emojis while the
// caret is in their word. The text keeps the focus; the list is a listbox.
import { type ReactElement, useEffect, useRef } from 'react'

import { Box, Paper, Popper } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'

import { type ComposerSuggestion } from './types'
import { Highlight } from '../Highlight/Highlight'

// 8 px between the field and the list, and from the edges of the window
const modifiers = [
  { name: 'offset', options: { offset: [0, 8] } },
  { name: 'preventOverflow', options: { padding: 8 } }
]

/**
 * The listbox of suggestions over the composer field.
 *
 * Purpose: offers people, rooms, commands or emojis while the caret is in
 * their word; the arrows of the field move `activeIndex`.
 * How it works: a capped, scrolling Paper in a Popper, a layer of its own
 * portalled into the body of the document of `anchor` (the overlay of Twake
 * Space for a dialog there, D111), above the dialogs: no box around the
 * composer, a dialog of a photo either, cuts it. Popper.js flips it under the
 * field and keeps it in the window. An Effect brings the active option into
 * view inside it each time `activeIndex` changes (an Effect, as it
 * synchronises with the scroll position of the DOM, outside React).
 * Used by: Composer.
 */
export function SuggestionList({
  id,
  kind,
  label,
  query,
  suggestions,
  activeIndex,
  anchor,
  onPick
}: {
  id: string
  /** The field the list stands over. */
  anchor: HTMLElement | null
  kind: string
  label: string | undefined
  /** What was typed: shown in bold in each label. */
  query: string
  suggestions: readonly ComposerSuggestion[]
  activeIndex: number
  onPick: (suggestion: ComposerSuggestion) => void
}): ReactElement {
  const list = useRef<HTMLDivElement>(null)
  // The highlighted row stays in view as the arrows move it. `nearest`
  // scrolls no further than needed: the list moves, the page stays put while
  // the list is on screen.
  useEffect(() => {
    // jsdom has no scrollIntoView
    const option: Partial<Element> | null | undefined =
      list.current?.querySelector('[aria-selected="true"]')
    option?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex])
  return (
    // No transition: the list goes at once on Escape or a pick
    <Popper
      open
      anchorEl={anchor}
      placement="top-start"
      modifiers={modifiers}
      sx={theme => ({ zIndex: theme.zIndex.modal + 1 })}
    >
      <Paper
        ref={list}
        id={id}
        role="listbox"
        aria-label={label}
        data-testid={`${kind}-suggestions`}
        elevation={3}
        sx={{
          minWidth: 280,
          maxWidth: 'calc(100vw - 16px)',
          py: 0.5,
          borderRadius: 3,
          // About seven rows, less on a short window, so that the list never
          // runs past the top of the screen; it scrolls inside its rounded
          // corners
          maxHeight: 'min(360px, 50dvh)',
          overflowY: 'auto'
        }}
      >
        {suggestions.map((suggestion, index) => (
          <Box
            key={suggestion.id}
            id={`${id}-${String(index)}`}
            role="option"
            aria-selected={index === activeIndex}
            data-testid={suggestion.testId ?? `${kind}-suggestion`}
            // Keeps the focus in the text while clicking
            onMouseDown={event => {
              event.preventDefault()
            }}
            onClick={() => {
              onPick(suggestion)
            }}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              px: 2,
              py: 0.75,
              cursor: 'pointer',
              backgroundColor:
                index === activeIndex ? 'action.selected' : undefined,
              [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } }
            }}
          >
            {suggestion.avatar}
            <Box sx={{ minWidth: 0 }}>
              <Box
                sx={{
                  typography: 'body2',
                  fontWeight: 500,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                <Highlight text={suggestion.label} query={query} />
              </Box>
              {suggestion.detail ? (
                <Box
                  sx={{
                    typography: 'caption',
                    color: 'text.secondary',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {suggestion.detail}
                </Box>
              ) : null}
            </Box>
          </Box>
        ))}
      </Paper>
    </Popper>
  )
}
