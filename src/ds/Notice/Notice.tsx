// Local design system: a secondary text in italics (a message that cannot
// be read, deleted, or of a kind not drawn). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

export function Notice({
  title,
  help,
  testId = 'undecryptable'
}: {
  title: string
  help?: string
  testId?: string
}): ReactElement {
  return (
    <div data-testid={testId}>
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ fontStyle: 'italic' }}
      >
        {title}
      </Typography>
      {help ? (
        <Typography variant="caption" color="text.secondary">
          {help}
        </Typography>
      ) : null}
    </div>
  )
}
