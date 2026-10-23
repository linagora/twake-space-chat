// Local design system: the mark of an assistant brought into a
// conversation, beside its name. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Assistant, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

export function AssistantMark({
  label,
  size = 16,
  'data-testid': testId
}: {
  /** What it means, read by screen readers. */
  label: string
  size?: number
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      component="span"
      role="img"
      aria-label={label}
      data-testid={testId}
      sx={{
        display: 'inline-flex',
        flexShrink: 0,
        alignSelf: 'center',
        // Grey, as the other marks beside a name (key, pin, muted)
        color: 'action.active'
      }}
    >
      <Icon icon={Assistant} size={size} aria-hidden />
    </Box>
  )
}
