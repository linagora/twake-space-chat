import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { visuallyHidden } from '../visuallyHidden'

export function LiveStatus({ text }: { text: string }): ReactElement {
  return (
    <Box role="status" sx={visuallyHidden}>
      {text}
    </Box>
  )
}
