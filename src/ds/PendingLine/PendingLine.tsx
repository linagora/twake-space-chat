import { type ReactElement } from 'react'

import { Skeleton, Typography } from '@linagora/twake-mui'

import { rem } from '../rem'

/** The second line of a row, not known yet, at the height it will have. */
export function PendingLine({ isDense }: { isDense: boolean }): ReactElement {
  return (
    <Typography
      variant="caption"
      component="div"
      aria-hidden
      sx={{ fontWeight: 500, fontSize: isDense ? rem(11) : rem(13) }}
    >
      <Skeleton width="60%" animation={false} />
    </Typography>
  )
}
