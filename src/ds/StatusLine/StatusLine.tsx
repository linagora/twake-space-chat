// Local design system: the line under a person's name, `status · presence`
// (Clément, 2026-10-28). The status cuts with an ellipsis first (its whole
// text in a tip), the presence never; what someone is typing replaces both.
import { useEffect, useRef, type ReactElement } from 'react'

import { Box, Tooltip, useTheme } from '@linagora/twake-mui'

export function StatusLine({
  typing,
  status,
  presence
}: {
  typing?: string | null
  status?: string | null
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
  if (!typing && !status && !presence) return null
  return (
    <Box
      component="span"
      key={kind}
      data-testid="status-line"
      sx={{
        display: 'flex',
        minWidth: 0,
        ...(isSwap && {
          animation: 'status-line-fade 150ms ease-out',
          '@keyframes status-line-fade': {
            from: { opacity: 0 },
            to: { opacity: 1 }
          },
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
        })
      }}
    >
      {typing ? (
        <Box
          component="span"
          sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          {typing}
        </Box>
      ) : (
        <>
          {status ? (
            <Tooltip title={status}>
              <Box
                component="span"
                data-testid="status-line-status"
                sx={{
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {status}
              </Box>
            </Tooltip>
          ) : null}
          {status && presence ? (
            <Box component="span" aria-hidden sx={{ flexShrink: 0, px: 0.5 }}>
              ·
            </Box>
          ) : null}
          {presence ? (
            <Box
              component="span"
              data-testid="status-line-presence"
              sx={{
                flexShrink: 0,
                whiteSpace: 'nowrap',
                // Lighter than the status
                color: status ? theme.vars.palette.text.disabled : undefined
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
