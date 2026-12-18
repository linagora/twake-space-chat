import { type ReactElement } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { UnreadMarks } from '@/ds/RoomRow/RoomRow'
import { ExpandMore } from '@/ds/icons'
import { CHEVRON_TURN } from '@/ds/motion'

export interface SectionTitleProps {
  children: string
  expander?: { isOpen: boolean; onToggle: () => void }
  unread?: {
    count: number
    hasMention: boolean
    label: string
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
          {folded ? (
            <UnreadMarks {...folded} data-testid="section-unread" />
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
