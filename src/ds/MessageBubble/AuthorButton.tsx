import { type ReactElement, type ReactNode } from 'react'

import { ButtonBase, Tooltip } from '@linagora/twake-mui'

import { CAN_HOVER } from '../hover'

export function AuthorButton({
  onClick,
  label,
  isRound = false,
  isPointerOnly = false,
  children
}: {
  onClick: (() => void) | undefined
  label: string | undefined
  isRound?: boolean
  isPointerOnly?: boolean
  children: ReactNode
}): ReactElement {
  if (!onClick) return <>{children}</>
  return (
    <Tooltip title={label} describeChild>
      <ButtonBase
        aria-label={isPointerOnly ? undefined : label}
        aria-hidden={isPointerOnly || undefined}
        tabIndex={isPointerOnly ? -1 : undefined}
        data-testid="message-author"
        onClick={onClick}
        sx={theme => ({
          borderRadius: isRound ? '50%' : 1,
          flexShrink: isRound ? 0 : 1,
          minWidth: 24,
          minHeight: 24,
          textAlign: 'left',
          ...(!isRound && {
            [CAN_HOVER]: {
              '&:hover > *': {
                color: theme.vars.palette.primary.dark,
                ...theme.applyStyles('dark', {
                  color: theme.vars.palette.primary.light
                })
              }
            }
          }),
          '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main' }
        })}
      >
        {children}
      </ButtonBase>
    </Tooltip>
  )
}
