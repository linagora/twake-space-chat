// Local design system: what a space shows in place of a conversation, as the
// mockup of Twake Chat draws it: its picture, its name, who may come in, what
// it is for, and its actions. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Globe, Icon, Lock } from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

import { clampLines } from '../text'

export function SpaceCard({
  avatar,
  name,
  kind,
  isOpenToAll,
  members,
  description,
  actions,
  children
}: {
  avatar: ReactNode
  name: string
  /** « Private space », « Public space ». */
  kind: string
  /** Anyone may join: a globe in place of the lock. */
  isOpenToAll: boolean
  /** « 5 members ». */
  members: string
  description?: string | null
  /** The buttons under the description. */
  actions: ReactNode
  /** Under the actions, across the card: its channels. */
  children?: ReactNode
}): ReactElement {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
      <Box
        data-testid="space-landing"
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 1.5,
          width: '100%',
          maxWidth: 420,
          p: 4,
          borderRadius: '16px',
          textAlign: 'center',
          backgroundColor: 'background.paper'
        }}
      >
        {avatar}
        {/* Two lines at most, a long word broken anywhere; whole in its tip */}
        <Typography
          variant="h4"
          component="h2"
          title={name}
          sx={{ fontWeight: 700, ...clampLines(2) }}
        >
          {name}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Icon icon={isOpenToAll ? Globe : Lock} size={16} />
          <Typography variant="body2">
            <Box component="span" sx={{ fontWeight: 700 }}>
              {kind}
            </Box>{' '}
            <Box component="span" sx={{ color: 'text.secondary' }}>
              {members}
            </Box>
          </Typography>
        </Box>
        {description ? (
          <Typography variant="body2" color="text.secondary">
            {description}
          </Typography>
        ) : null}
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 1
          }}
        >
          {actions}
        </Box>
        {children ? (
          <Box sx={{ width: '100%', textAlign: 'start' }}>{children}</Box>
        ) : null}
      </Box>
    </Box>
  )
}
