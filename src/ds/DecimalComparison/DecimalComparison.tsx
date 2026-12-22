import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

export function DecimalComparison({
  decimals
}: {
  decimals: readonly [number, number, number]
}): ReactElement {
  return (
    <Typography
      variant="h4"
      component="p"
      align="center"
      data-testid="verification-decimals"
      sx={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '0.05em' }}
    >
      {decimals.join('-')}
    </Typography>
  )
}
