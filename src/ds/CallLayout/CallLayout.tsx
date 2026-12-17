import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import { CALL_CONVERSATION_WIDTH } from '../ChatShell/layout'

export function CallLayout({
  isActive,
  isAloneWhenNarrow = false,
  call,
  above,
  children
}: {
  isActive: boolean
  isAloneWhenNarrow?: boolean
  call: ReactNode
  above?: ReactNode
  children: ReactNode
}): ReactElement {
  const { breakpoints } = useTheme()
  const wide = breakpoints.up('md')
  const narrow = breakpoints.down('md')
  const hiddenWhenNarrow =
    isActive && isAloneWhenNarrow ? { [narrow]: { display: 'none' } } : {}
  return (
    <>
      <Box sx={{ display: 'contents', ...hiddenWhenNarrow }}>{above}</Box>
      <Box
        sx={
          isActive
            ? {
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                [wide]: { flexDirection: 'row' }
              }
            : { display: 'contents' }
        }
      >
        {call}
        <Box
          data-testid={isActive ? 'call-conversation' : undefined}
          sx={
            isActive
              ? {
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  [wide]: {
                    flex: `0 0 ${String(CALL_CONVERSATION_WIDTH)}px`,
                    minWidth: 0,
                    borderLeft: 1,
                    borderColor: 'divider'
                  },
                  ...hiddenWhenNarrow
                }
              : { display: 'contents' }
          }
        >
          {children}
        </Box>
      </Box>
    </>
  )
}

export function CallCover({
  children,
  'data-testid': testId
}: {
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      data-testid={testId}
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: theme => theme.zIndex.appBar,
        display: 'flex',
        bgcolor: 'background.default'
      }}
    >
      {children}
    </Box>
  )
}
