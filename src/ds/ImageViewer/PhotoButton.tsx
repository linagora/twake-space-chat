import { type ReactElement, type ReactNode, type Ref } from 'react'

import { ButtonBase } from '@linagora/twake-mui'

/** The round avatar button that opens the shared image viewer. */
export function PhotoButton({
  label,
  ref,
  onClick,
  children
}: {
  label: string
  ref?: Ref<HTMLButtonElement>
  onClick: () => void
  children: ReactNode
}): ReactElement {
  return (
    <ButtonBase
      ref={ref}
      aria-label={label}
      aria-haspopup="dialog"
      data-testid="info-photo"
      onClick={onClick}
      sx={{ borderRadius: '50%' }}
    >
      {children}
    </ButtonBase>
  )
}
