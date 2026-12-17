import { type ReactElement, type ReactNode, type Ref } from 'react'

import { Box, Stack } from '@linagora/twake-mui'

export function FrameHost({
  ref,
  label
}: {
  ref: Ref<HTMLDivElement>
  label: string
}): ReactElement {
  return (
    <div
      ref={ref}
      data-testid="call-frame-host"
      role="region"
      aria-label={label}
      style={{ position: 'fixed', visibility: 'hidden' }}
    />
  )
}

export function FrameSlot({
  layer
}: {
  layer: 'room' | 'window'
}): ReactElement {
  return (
    <Box
      data-testid="call-frame-slot"
      data-layer={layer}
      sx={{ flex: 1, minWidth: 0, minHeight: 0 }}
    />
  )
}

export function FrameColumn({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minWidth: 0,
        minHeight: 0
      }}
    >
      {children}
    </Box>
  )
}

export function FrameBar({ children }: { children: ReactNode }): ReactElement {
  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{ justifyContent: 'flex-end', p: 1, pointerEvents: 'auto' }}
    >
      {children}
    </Stack>
  )
}
