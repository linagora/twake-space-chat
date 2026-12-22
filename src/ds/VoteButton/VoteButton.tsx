import { useId, type ReactElement } from 'react'

import { Icon, Up } from '@linagora/twake-icons'
import { ButtonBase, Typography, useTheme } from '@linagora/twake-mui'

import { tabularNums } from '@/ds/text'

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
