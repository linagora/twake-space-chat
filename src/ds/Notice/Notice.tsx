// Local design system: a secondary text in italics (a message that cannot
// be read). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

export function Notice({
  title,
  help
}: {
  title: string
  help: string
}): ReactElement {
  return (
    <div data-testid="undecryptable">
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ fontStyle: 'italic' }}
      >
        {title}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {help}
      </Typography>
    </div>
  )
}
