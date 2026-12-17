import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export const PICKER_SIZE = {
  p: 1,
  width: 352,
  height: 'min(552px, calc(100dvh - 32px))'
}

export function PickerPlaceholder({
  children
}: {
  children?: ReactNode
}): ReactElement {
  return <Box sx={PICKER_SIZE}>{children}</Box>
}
