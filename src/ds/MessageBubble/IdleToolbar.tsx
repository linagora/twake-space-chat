import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

const BUTTON_PX = 32

export function IdleToolbar({ count }: { count: number }): ReactElement {
  return <Box sx={{ width: count * BUTTON_PX, height: BUTTON_PX }} />
}
