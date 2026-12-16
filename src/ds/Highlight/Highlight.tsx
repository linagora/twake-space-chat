// Local design system: a text with the letters typed in a search marked in
// bold, as in Slack (« Quen » in « Quentin »). Candidate for twake-ui.
import { Fragment, type ReactElement } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import { findMatches } from './findMatches'

export function Highlight({
  text,
  query,
  isAccent = false,
  isFirstOnly = false
}: {
  text: string
  query: string
  /** The match in the accent colour, as the people picker (no tint). */
  isAccent?: boolean
  /** Only the first match is marked (a line that repeats the word). */
  isFirstOnly?: boolean
}): ReactElement {
  const theme = useTheme()
  const found = findMatches(text, query)
  const ranges = isFirstOnly ? found.slice(0, 1) : found
  if (ranges.length === 0) return <>{text}</>
  const parts: ReactElement[] = []
  let at = 0
  ranges.forEach(([from, to]) => {
    parts.push(
      <Fragment key={`t${String(from)}`}>{text.slice(at, from)}</Fragment>
    )
    parts.push(
      <Box
        key={`m${String(from)}`}
        component="mark"
        data-testid="highlight"
        sx={{
          // Said outright: a mark with no display is read as a block by the
          // accessible name (jsdom), « Po ll » for « Poll »
          display: 'inline',
          // The text keeps its colour: only a light tint and bold (AA)
          ...(isAccent
            ? { color: theme.vars.palette.primary.main, background: 'none' }
            : {
                color: 'inherit',
                borderRadius: 0.5,
                backgroundColor: theme.alpha(
                  theme.vars.palette.warning.main,
                  0.15
                )
              }),
          fontWeight: isAccent ? 600 : 700
        }}
      >
        {text.slice(from, to)}
      </Box>
    )
    at = to
  })
  parts.push(<Fragment key="end">{text.slice(at)}</Fragment>)
  return <>{parts}</>
}
