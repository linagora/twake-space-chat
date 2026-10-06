// Local design system: the reactions under a message, one chip per emoji
// with its count; the user's own are highlighted and a click toggles them.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Chip, Tooltip } from '@linagora/twake-mui'

export interface ReactionChip {
  key: string
  count: number
  isOwn: boolean
  /** « React with 👍 (2) », « Remove your 👍 ». */
  label: string
  /** Who gave it (« Pierre, Marie »): shown on hover and read after the label. */
  names?: string
}

export function ReactionChips({
  reactions,
  onToggle
}: {
  reactions: readonly ReactionChip[]
  onToggle: (key: string) => void
}): ReactElement | null {
  if (reactions.length === 0) return null
  return (
    <Box
      data-testid="reactions"
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}
    >
      {reactions.map(reaction => (
        <Tooltip
          key={reaction.key}
          title={reaction.names ?? ''}
          describeChild
          // No fade: half-faded, it fails the contrast (AA)
          slotProps={{ transition: { timeout: 0 } }}
        >
          <Chip
            size="small"
            data-testid="reaction"
            label={`${reaction.key} ${String(reaction.count)}`}
            aria-label={
              reaction.names
                ? `${reaction.label}: ${reaction.names}`
                : reaction.label
            }
            aria-pressed={reaction.isOwn}
            color={reaction.isOwn ? 'primary' : 'default'}
            variant={reaction.isOwn ? 'filled' : 'outlined'}
            onClick={() => {
              onToggle(reaction.key)
            }}
          />
        </Tooltip>
      ))}
    </Box>
  )
}
