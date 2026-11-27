// Local design system: the title of a group in a list, light, without the
// band of `ListSubheader`. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { ThreadBadge, UnreadBadge } from '@/ds/RoomRow/RoomRow'
import { ExpandMore } from '@/ds/icons'
import { CHEVRON_TURN } from '@/ds/motion'

export interface SectionTitleProps {
  children: string
  /**
   * A group that folds: the title is the button that folds it, its state
   * in `aria-expanded` (the « disclosure » of the WAI), the chevron at the
   * end as on a space.
   */
  expander?: { isOpen: boolean; onToggle: () => void }
  /** What is unread in the group: shown while it is folded. */
  unread?: {
    count: number
    hasMention: boolean
    label: string
    /** Followed threads have unread replies: an icon, named so. */
    threadLabel?: string
  }
}

export function SectionTitle({
  children,
  expander,
  unread
}: SectionTitleProps): ReactElement {
  const folded = expander && !expander.isOpen ? unread : undefined
  return (
    <Typography
      variant="caption"
      color="text.secondary"
      component="h2"
      sx={{ display: 'block', px: 2, pt: 2, pb: 0.75 }}
    >
      {expander ? (
        <Box
          component="button"
          type="button"
          aria-expanded={expander.isOpen}
          data-testid="section-expander"
          onClick={expander.onToggle}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            width: '100%',
            p: 0,
            border: 0,
            borderRadius: 1,
            background: 'none',
            font: 'inherit',
            color: 'inherit',
            textAlign: 'start',
            cursor: 'pointer',
            ...CHEVRON_TURN
          }}
        >
          <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
            {children}
          </Box>
          {folded?.threadLabel ? (
            <ThreadBadge label={folded.threadLabel} />
          ) : null}
          {folded && (folded.count > 0 || folded.hasMention) ? (
            <UnreadBadge
              count={folded.count}
              hasMention={folded.hasMention}
              label={folded.label}
              data-testid="section-unread"
            />
          ) : null}
          <ExpandMore
            width={18}
            height={18}
            fill="currentColor"
            aria-hidden
            style={{
              transform: expander.isOpen ? undefined : 'rotate(-90deg)'
            }}
          />
        </Box>
      ) : (
        children
      )}
    </Typography>
  )
}
