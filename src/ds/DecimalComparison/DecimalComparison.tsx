// Local design system: the three numbers two devices show to be compared
// during a verification when the SAS is the decimal one, large. Candidate
// for twake-ui.
import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

/**
 * The three numbers of the decimal SAS, joined by dashes (XXXX-XXXX-XXXX).
 * A plain text, so a screen reader reads the numbers in order.
 *
 * Used by: DeviceVerificationDialog.
 */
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
