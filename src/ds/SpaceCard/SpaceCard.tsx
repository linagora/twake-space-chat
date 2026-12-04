// Local design system: the page of a space, laid out as a list in one column
// (the name is kept from the card it replaced): its picture, name, who may
// come in, what it is for and its actions on top, its sections of channels
// under them. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Globe, Icon, Lock } from '@linagora/twake-icons'
import { Box, Button, Typography } from '@linagora/twake-mui'

import { clampLines } from '../text'

export function SpaceCard({
  avatar,
  name,
  kind,
  isOpenToAll,
  stats,
  description,
  addDescription,
  actions,
  children
}: {
  avatar: ReactNode
  name: string
  /** « Private space », « Public space ». */
  kind: string
  /** Anyone may join: a globe in place of the lock. */
  isOpenToAll: boolean
  /** « 5 members · 3 channels ». */
  stats: string
  description?: string | null
  /** In place of a missing description: the way to write one, when allowed. */
  addDescription?: { label: string; onClick: () => void }
  /** The buttons on the right of the header, under it when narrow. */
  actions: ReactNode
  /** Under the header: the sections of channels. */
  children?: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="space-landing"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        width: '100%',
        maxWidth: 720,
        mx: 'auto',
        p: 3,
        boxSizing: 'border-box'
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 2
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            flex: '1 1 280px',
            minWidth: 0
          }}
        >
          <Box sx={{ flexShrink: 0 }}>{avatar}</Box>
          <Box sx={{ minWidth: 0 }}>
            {/* Two lines at most, a long word broken anywhere; whole in its tip */}
            <Typography
              variant="h4"
              component="h2"
              title={name}
              sx={{ fontWeight: 700, ...clampLines(2) }}
            >
              {name}
            </Typography>
            <Box
              sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}
            >
              <Icon icon={isOpenToAll ? Globe : Lock} size={16} />
              <Typography variant="body2">
                <Box component="span" sx={{ fontWeight: 700 }}>
                  {kind}
                </Box>{' '}
                <Box component="span" sx={{ color: 'text.secondary' }}>
                  · {stats}
                </Box>
              </Typography>
            </Box>
            {description ? (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {description}
              </Typography>
            ) : addDescription ? (
              <Button
                size="small"
                data-testid="space-add-description"
                onClick={addDescription.onClick}
              >
                {addDescription.label}
              </Button>
            ) : null}
          </Box>
        </Box>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 1
          }}
        >
          {actions}
        </Box>
      </Box>
      {children}
    </Box>
  )
}
