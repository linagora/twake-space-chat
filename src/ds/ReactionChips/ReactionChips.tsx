// Local design system: the reactions under a message, one chip per emoji
// with its count, or the faces of those who gave it while they are few; the
// user's own are highlighted and a click toggles them.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Chip, Tooltip } from '@linagora/twake-mui'

export interface ReactionChip {
  key: string
  count: number
  isOwn: boolean
  /** « React with 👍 (2) », « Remove your 👍 ». */
  label: string
  /** Who gave it (« Pierre, Marie »): shown on hover and read after the label. */
  names?: string
  /** The faces of who gave it, in order: shown in place of the count up to three. */
  avatars?: readonly ReactNode[]
}

/** Beyond that many, the count stands for the faces (as Telegram does). */
const MAX_AVATARS = 3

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
        <Tooltip key={reaction.key} title={reaction.names ?? ''} describeChild>
          <Chip
            size="small"
            data-testid="reaction"
            label={
              reaction.avatars &&
              reaction.avatars.length > 0 &&
              reaction.count <= MAX_AVATARS ? (
                <Box
                  component="span"
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5
                  }}
                >
                  {reaction.key}
                  <Box
                    component="span"
                    data-testid="reaction-avatars"
                    sx={{
                      display: 'inline-flex',
                      '& > *:not(:first-of-type)': { ml: -0.5 }
                    }}
                  >
                    {reaction.avatars}
                  </Box>
                </Box>
              ) : (
                `${reaction.key} ${String(reaction.count)}`
              )
            }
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
