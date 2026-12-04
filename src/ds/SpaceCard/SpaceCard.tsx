// Local design system: the page of a space, laid out as a list in one column
// (the name is kept from the card it replaced): its picture, name, who may
// come in, what it is for and its actions on top, its sections of channels
// under them. Candidate for twake-ui.
import { Fragment, type ReactElement, type ReactNode } from 'react'

import { Globe, Icon, Lock } from '@linagora/twake-icons'
import { Box, Button, Typography } from '@linagora/twake-mui'

import { CANNOT_HOVER } from '../hover'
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
        // No side padding: the sections' panels carry their own `mx: 2`, the
        // header takes the same
        py: 3,
        boxSizing: 'border-box'
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 2,
          px: 2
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
              sx={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 1,
                mt: 0.5
              }}
            >
              <Box sx={{ mt: 0.25, display: 'flex', flexShrink: 0 }}>
                <Icon icon={isOpenToAll ? Globe : Lock} size={16} />
              </Box>
              {/* Wraps between the items, at a « · », never inside one */}
              {/* minWidth 0: a flex item grows to its content otherwise, and the line never wraps */}
              <Typography variant="body2" sx={{ minWidth: 0 }}>
                {[kind, ...stats.split(' · ')].map((item, index, items) => (
                  <Fragment key={item}>
                    <Box
                      component="span"
                      sx={{
                        whiteSpace: 'nowrap',
                        ...(index === 0
                          ? { fontWeight: 700 }
                          : { color: 'text.secondary' })
                      }}
                    >
                      {index < items.length - 1 ? `${item} ·` : item}
                    </Box>
                    {/* The space is outside the nowrap span: it is the break */}{' '}
                  </Fragment>
                ))}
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
                // Text starts on the left edge of the name: the button's own
                // left padding pulled back. twake-mui gives a small text
                // button `padding: 8px 16px` (overrides.js, MuiButton), i.e.
                // spacing 2. On touch the faked hover would
                // leave a pill: none
                sx={{
                  ml: -2,
                  '&:hover': {
                    [CANNOT_HOVER]: { backgroundColor: 'transparent' }
                  }
                }}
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
