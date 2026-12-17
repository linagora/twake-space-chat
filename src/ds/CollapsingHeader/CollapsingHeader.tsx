import {
  type FocusEventHandler,
  type ReactElement,
  type ReactNode,
  type Ref
} from 'react'

import { Box } from '@linagora/twake-mui'

import { EASE_OUT } from '../motion'

export interface CollapsingHeaderProps {
  collapsed: boolean
  headerRef?: Ref<HTMLDivElement>
  onFocus?: FocusEventHandler<HTMLElement>
  onBlur?: FocusEventHandler<HTMLElement>
  children: ReactNode
  'data-testid'?: string
}

export function CollapsingHeader({
  collapsed,
  headerRef,
  onFocus,
  onBlur,
  children,
  'data-testid': testId
}: CollapsingHeaderProps): ReactElement {
  return (
    <Box
      ref={headerRef}
      data-testid={testId}
      data-collapsed={collapsed ? 'true' : 'false'}
      inert={collapsed}
      aria-hidden={collapsed || undefined}
      onFocus={onFocus}
      onBlur={onBlur}
      sx={{
        position: 'sticky',
        top: 0,
        zIndex: theme => theme.zIndex.mobileStepper,
        bgcolor: theme => theme.vars.palette.background.paper,
        transform: collapsed ? 'translateY(-100%)' : 'none',
        transition: `transform 200ms ${EASE_OUT}`,
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' }
      }}
    >
      {children}
    </Box>
  )
}
