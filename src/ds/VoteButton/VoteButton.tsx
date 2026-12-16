// Local design system: the vote of a post of a forum: the arrow over the
// count in a small square, a toggle. Candidate for twake-ui.
import { useId, type ReactElement } from 'react'

import { Icon, Up } from '@linagora/twake-icons'
import { ButtonBase, Typography, useTheme } from '@linagora/twake-mui'

import { tabularNums } from '@/ds/text'

/**
 * A toggle: pressed once the user voted, in the primary colour.
 *
 * How it works: `label` names the button (the post it votes for) and the
 * count is its description (`aria-describedby`), so that a screen reader
 * says both while the name stays the post's. Colours come from `theme.vars`
 * so that they follow the dark scheme.
 *
 * Used by: ForumPostRow.
 */
export function VoteButton({
  count,
  isVoted,
  label,
  onToggle,
  'data-testid': testId
}: {
  count: number
  isVoted: boolean
  label: string
  onToggle: () => void
  'data-testid'?: string
}): ReactElement {
  const palette = useTheme().vars.palette
  const countId = useId()
  const color = isVoted ? palette.primary.main : palette.text.secondary
  return (
    <ButtonBase
      data-testid={testId}
      aria-pressed={isVoted}
      aria-label={label}
      aria-describedby={countId}
      onClick={onToggle}
      sx={{
        flexDirection: 'column',
        width: 48,
        height: 56,
        borderRadius: '12px',
        border: 1,
        borderColor: isVoted ? palette.primary.main : palette.divider,
        color,
        flexShrink: 0,
        '&.Mui-focusVisible': { outline: `2px solid ${palette.primary.main}` }
      }}
    >
      <Icon icon={Up} size={20} />
      <Typography
        id={countId}
        variant="body2"
        sx={{ fontWeight: 600, color, ...tabularNums }}
      >
        {count}
      </Typography>
    </ButtonBase>
  )
}
