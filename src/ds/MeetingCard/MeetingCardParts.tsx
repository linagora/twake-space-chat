// Local design system: the parts of `MeetingCard`, the date tile and its
// links, apart so that the card reads as its layout.
import { type ReactElement } from 'react'

import { Icon, type IconProps } from '@linagora/twake-icons'
import { Box, Button, Link } from '@linagora/twake-mui'

import { modifiedClick } from '../RichText/modifiedClick'
import { Videocam } from '../icons'
import { rem } from '../rem'

/** The tile of the mockup: a small calendar page. */
const TILE = 48

/**
 * A link of the card, opened in a new tab: a link, not a text button, so
 * no padding; 24 px high, the target of WCAG 2.2; in the orange of
 * Calendar. The event in Calendar, centred under the actions, and a video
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
        fontWeight: 500,
        color: theme.vars.palette.warning.dark,
        // The dark orange is too dark on the dark scheme: its light one
        ...theme.applyStyles('dark', {
          color: theme.vars.palette.warning.light
        })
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
 * The small calendar page on the band: the month in the orange of
 * Calendar, upper case, the day under it. Used by: MeetingCard.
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
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        pt: 0.75,
        pb: 0.875,
        borderRadius: 1.25,
        border: `1px solid ${theme.vars.palette.divider}`,
        backgroundColor: theme.vars.palette.background.paper
      })}
    >
      <Box
        component="span"
        sx={theme => ({
          color: theme.vars.palette.warning.dark,
          ...theme.applyStyles('dark', {
            color: theme.vars.palette.warning.main
          }),
          fontSize: rem(10),
          whiteSpace: 'nowrap',
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase'
        })}
      >
        {month}
      </Box>
      <Box
        component="span"
        sx={{ fontSize: rem(22), fontWeight: 600, lineHeight: 1.1 }}
      >
        {day}
      </Box>
    </Box>
  )
}
