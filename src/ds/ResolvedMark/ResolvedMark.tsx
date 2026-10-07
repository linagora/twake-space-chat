// Local design system: the check of a resolved thread, named for screen
// readers. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { CheckCircle, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

export function ResolvedMark({ label }: { label: string }): ReactElement {
  return (
    <Box
      component="span"
      role="img"
      aria-label={label}
      data-testid="thread-resolved"
      sx={{ display: 'inline-flex', flexShrink: 0, color: 'text.secondary' }}
    >
      <Icon icon={CheckCircle} size={16} />
    </Box>
  )
}
