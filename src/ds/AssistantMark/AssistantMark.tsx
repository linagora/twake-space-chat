import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { AssistantIcon } from '../AssistantIcon/AssistantIcon'

export function AssistantMark({
  label,
  size = 16,
  'data-testid': testId
}: {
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
        color: 'action.active'
      }}
    >
      <AssistantIcon size={size} />
    </Box>
  )
}
