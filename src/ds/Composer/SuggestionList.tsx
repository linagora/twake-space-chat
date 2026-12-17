import { type ReactElement, useEffect, useRef } from 'react'

import { Box, Paper, Popper } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'

import { type ComposerSuggestion } from './types'
import { Highlight } from '../Highlight/Highlight'

const modifiers = [
  { name: 'offset', options: { offset: [0, 8] } },
  { name: 'preventOverflow', options: { padding: 8 } }
]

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
  anchor: HTMLElement | null
  kind: string
  label: string | undefined
  query: string
  suggestions: readonly ComposerSuggestion[]
  activeIndex: number
  onPick: (suggestion: ComposerSuggestion) => void
}): ReactElement {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const option: Partial<Element> | null | undefined =
      list.current?.querySelector('[aria-selected="true"]')
    option?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex])
  return (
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
