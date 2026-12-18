import {
  type KeyboardEventHandler,
  type ReactElement,
  type ReactNode,
  type Ref
} from 'react'

import { Box } from '@linagora/twake-mui'

export function KeyScope({
  onKeyDown,
  children,
  ref,
  'data-thread-id': threadId
}: {
  onKeyDown: KeyboardEventHandler<HTMLElement>
  children: ReactNode
  ref?: Ref<HTMLElement>
  'data-thread-id'?: string
}): ReactElement {
  return (
    <Box
      sx={{ display: 'contents' }}
      ref={ref}
      onKeyDown={onKeyDown}
      data-thread-id={threadId}
    >
      {children}
    </Box>
  )
}
