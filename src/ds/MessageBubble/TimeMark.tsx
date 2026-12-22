import { type ReactElement, type ReactNode } from 'react'

import { ButtonBase, Tooltip } from '@linagora/twake-mui'

export function TimeMark({
  label,
  icon,
  children,
  ...props
}: {
  label: string
  icon: ReactNode
  children: ReactNode
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    <Tooltip title={label}>
      <ButtonBase
        {...props}
        sx={{
          gap: 0.5,
          typography: 'caption',
          fontWeight: 500,
          color: 'primary.main',
          borderRadius: 1,
          minHeight: 24,
          pt: '8px',
          mt: '-8px',
          '&.Mui-focusVisible': {
            outline: 2,
            outlineColor: 'primary.main',
            outlineOffset: 0
          }
        }}
      >
        {icon}
        {children}
      </ButtonBase>
    </Tooltip>
  )
}
