// Local design system: a mark in the row of the time of a bubble that is a
// button: a small icon and one word (« Original » / « Translate » of a
// translated message).
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { ButtonBase, Tooltip } from '@linagora/twake-mui'

/**
 * A small button for the row of the time of a `MessageBubble` (its
 * `beforeTime`): an icon, then one word, both in the primary blue (the icon
 * inherits the colour of the button).
 *
 * How it works: the twake-mui `Tooltip` names the button with `label` (its
 * `aria-label`, which should hold the word shown) and says it in a tip on
 * hover and on keyboard focus. No `describeChild`: it would also set a native
 * `title` while the tip is closed.
 *
 * Used by: `TranslationMark` of `ui/MessageTranslation`.
 *
 * @param label What the button is and does (« Translated by Scribe · Show
 * original »): its name and its tooltip.
 * @param children The word shown.
 */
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
          // A target of 24 px (WCAG 2.2, 2.5.8) that leaves the row of the
          // time as tall as its text: what exceeds it hangs above the line
          // only (a padding the margin takes back), never below, where the
          // reactions straddle the foot of the bubble and would take the click
          minHeight: 24,
          pt: '8px',
          mt: '-8px',
          // The ring against the button: the time is 4 px away, and the 2 px
          // offset of the theme would touch it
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
