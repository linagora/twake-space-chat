// Local design system: the avatar or the name of a message author, as a button
// when the author can be opened.
import { type ReactElement, type ReactNode } from 'react'

import { ButtonBase, Tooltip } from '@linagora/twake-mui'

import { CAN_HOVER } from '../hover'

/** The avatar or the name as a button, when the author can be opened. */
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
  /**
   * The avatar repeats the button of the name: one stop for the keyboard
   * and one name for screen readers (its initials are not its label).
   */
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
          // The name gives way inside the bubble, cut by its ellipsis (its
          // tooltip says it whole); the avatar keeps its size
          flexShrink: isRound ? 0 : 1,
          // A target of 24 px at least (WCAG 2.2, 2.5.8): a short name is
          // smaller
          minWidth: 24,
          minHeight: 24,
          textAlign: 'left',
          // Nothing underlines on hover (Clément, 2026-11-25): the name,
          // `primary.main` at rest, takes a stronger blue; the round avatar
          // keeps its look, the whole circle is the target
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
