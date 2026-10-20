// Local design system: the small grey title of a group of rows in a panel
// (« Administration », « Danger zone »). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

import { visuallyHidden } from '../visuallyHidden'

export function GroupLabel({
  children,
  isUppercase = false,
  isHidden = false
}: {
  children: string
  isUppercase?: boolean
  /** Read by screen readers only: keeps the order of the headings. */
  isHidden?: boolean
}): ReactElement {
  return (
    <Typography
      variant="caption"
      color="text.secondary"
      component="h2"
      sx={
        isHidden
          ? visuallyHidden
          : {
              display: 'block',
              px: 2,
              pt: 1.5,
              pb: 0.5,
              textTransform: isUppercase ? 'uppercase' : 'none'
            }
      }
    >
      {children}
    </Typography>
  )
}
