// Local design system: the parts of `MeetingCard`, the date tile and its
// links, apart so that the card reads as its layout.
import { type ReactElement } from 'react'

import { Icon, type IconProps } from '@linagora/twake-icons'
import { Box, Button, Link } from '@linagora/twake-mui'

import { modifiedClick } from '../RichText/modifiedClick'
import { Videocam } from '../icons'
import { rem } from '../rem'

/** The date icon of the Figma frame (44390:12286): 50 px square. */
const TILE = 50

/**
 * A link of the card, opened in a new tab: a link, not a text button, so
 * no padding; 24 px high, the target of WCAG 2.2; in the primary
 * colour of the theme (Figma). The event in Calendar, centred under the actions, and a video
 * link nobody vouches for, with its icon. Used by: MeetingCard.
 */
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

/**
 * « Join », the join of a video conference the screen vouches for (the
 * origin of Meet): a link opened in a new tab, styled as the orange button
 * of Calendar (the warning of the theme, which follows the dark scheme). A
 * plain click first goes to `onJoinClick`, which may keep it in the page (a
 * call window of Twake Space): true when it did, the link is then not
 * followed, as `onWebLinkClick` of RichText. `isWide`: the width of its row,
 * as on the card. Used by: MeetingCard, ui/RoomMeetingRow.
 */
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
      // One line (a label of one or two words): on a phone the space of
      // « Tham gia » broke it in two at 196 px, the bubble of 320 px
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

/**
 * The date icon of the card: a white rounded square, its top third an
 * orange band holding the month in white, the day under it, outside the
 * band. Used by: MeetingCard.
 */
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
