import { type ReactElement } from 'react'

import { Icon, type IconProps } from '@linagora/twake-icons'
import { Box, Button, Link } from '@linagora/twake-mui'

import { modifiedClick } from '../RichText/modifiedClick'
import { Videocam } from '../icons'
import { rem } from '../rem'

const TILE = 50

export function CardLink({
  href,
  icon,
  isCentred = false,
  children,
  'data-testid': testId
}: {
  href: string
  icon?: IconProps['icon']
  isCentred?: boolean
  children: string
  'data-testid'?: string
}): ReactElement {
  return (
    <Link
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={testId}
      variant="body3"
      underline="hover"
      sx={theme => ({
        display: 'inline-flex',
        alignItems: 'center',
        alignSelf: isCentred ? 'center' : undefined,
        gap: 1,
        minHeight: 24,
        minWidth: 0,
        maxWidth: '100%',
        overflowWrap: 'anywhere',
        fontSize: rem(12.6),
        fontWeight: 500,
        color: theme.vars.palette.primary.main
      })}
    >
      {icon ? <Icon icon={icon} /> : null}
      {children}
    </Link>
  )
}

export function JoinLink({
  href,
  children,
  onJoinClick,
  isWide = false,
  'data-testid': testId
}: {
  href: string
  children: string
  onJoinClick?: (href: string) => boolean
  isWide?: boolean
  'data-testid': string
}): ReactElement {
  return (
    <Button
      variant="contained"
      color="warning"
      size={isWide ? 'medium' : 'small'}
      component="a"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={testId}
      startIcon={<Icon icon={Videocam} />}
      sx={{
        flexShrink: 0,
        whiteSpace: 'nowrap',
        ...(isWide && { flex: 1, minWidth: 0 })
      }}
      onClick={event => {
        if (!modifiedClick(event) && onJoinClick?.(href)) event.preventDefault()
      }}
    >
      {children}
    </Button>
  )
}

export function DateTile({
  month,
  day
}: {
  month: string
  day: string
}): ReactElement {
  return (
    <Box
      sx={theme => ({
        flexShrink: 0,
        width: TILE,
        height: TILE,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        overflow: 'hidden',
        borderRadius: '11.8px',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.16)',
        backgroundColor: theme.vars.palette.background.paper
      })}
    >
      <Box
        sx={theme => ({
          alignSelf: 'stretch',
          height: '31%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.vars.palette.warning.main,
          color: theme.vars.palette.warning.contrastText,
          fontSize: rem(8.8),
          fontWeight: 600,
          whiteSpace: 'nowrap',
          textTransform: 'uppercase'
        })}
      >
        {month}
      </Box>
      <Box
        component="span"
        sx={{ fontSize: rem(27), fontWeight: 300, lineHeight: 1.1 }}
      >
        {day}
      </Box>
    </Box>
  )
}
