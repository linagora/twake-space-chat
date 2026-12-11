// Local design system: the line under a person's name, `status · presence`
// (Clément, 2026-10-28). The status cuts with an ellipsis first (its whole
// text in a tip), the presence never; what someone is typing replaces both.
import { useEffect, useRef, type ReactElement } from 'react'

import { Box, Tooltip, useTheme } from '@linagora/twake-mui'

import { oneLine } from '@/ds/text'

import { EASE_OUT } from '../motion'

export function StatusLine({
  typing,
  status,
  busy,
  presence
}: {
  typing?: string | null
  status?: string | null
  /** « In a meeting until 15:00 », ready from the screen. */
  busy?: string | null
  presence?: string | null
}): ReactElement | null {
  const theme = useTheme()
  const kind = typing ? 'typing' : 'line'
  const previous = useRef(kind)
  // A fade of the swap, never on first render
  const isSwap = previous.current !== kind
  useEffect(() => {
    previous.current = kind
  }, [kind])
  if (!typing && !status && !busy && !presence) return null
  return (
    <Box
      component="span"
      key={kind}
      data-testid="status-line"
      sx={{
        display: 'flex',
        minWidth: 0,
        ...(isSwap && {
          animation: `status-line-fade 150ms ${EASE_OUT}`,
          '@keyframes status-line-fade': {
            from: { opacity: 0 },
            to: { opacity: 1 }
          },
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
        })
      }}
    >
      {typing ? (
        // One line: many people typing never makes the header grow
        <Box component="span" sx={{ minWidth: 0, ...oneLine }}>
          {typing}
        </Box>
      ) : (
        <>
          {status ? (
            <Tooltip title={status}>
              <Box
                component="span"
                data-testid="status-line-status"
                // A status in Arabic keeps its start, the ellipsis at its end
                dir="auto"
                sx={{ minWidth: 0, ...oneLine }}
              >
                {status}
              </Box>
            </Tooltip>
          ) : null}
          {status && busy ? <Dot /> : null}
          {busy ? (
            // « In a meeting until 15:00 », from the calendar (D466 line)
            <Box
              component="span"
              data-testid="status-line-busy"
              sx={{ minWidth: 0, ...oneLine }}
            >
              {busy}
            </Box>
          ) : null}
          {(status || busy) && presence ? <Dot /> : null}
          {presence ? (
            <Box
              component="span"
              data-testid="status-line-presence"
              sx={{
                flexShrink: 0,
                whiteSpace: 'nowrap',
                // Lighter than what comes before it
                color:
                  status || busy ? theme.vars.palette.text.disabled : undefined
              }}
            >
              {presence}
            </Box>
          ) : null}
        </>
      )}
    </Box>
  )
}

/** The dot between two parts of the line. */
function Dot(): ReactElement {
  return (
    <Box component="span" aria-hidden sx={{ flexShrink: 0, px: 0.5 }}>
      ·
    </Box>
  )
}
