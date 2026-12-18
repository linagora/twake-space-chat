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
  kind: string
  isOpenToAll: boolean
  stats: string
  description?: string | null
  addDescription?: { label: string; onClick: () => void }
  actions: ReactNode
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
                    </Box>{' '}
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
