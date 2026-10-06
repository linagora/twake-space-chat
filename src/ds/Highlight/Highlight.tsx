// Local design system: a text with the letters typed in a search marked in
// bold, as in Slack (« Quen » in « Quentin »). Candidate for twake-ui.
import { Fragment, type ReactElement } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import { findMatches } from './findMatches'

export function Highlight({
  text,
  query
}: {
  text: string
  query: string
}): ReactElement {
  const theme = useTheme()
  const ranges = findMatches(text, query)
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
          // The text keeps its colour: only a light tint and bold (AA)
          color: 'inherit',
          fontWeight: 700,
          borderRadius: 0.5,
          backgroundColor: theme.alpha(theme.vars.palette.primary.main, 0.14)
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
