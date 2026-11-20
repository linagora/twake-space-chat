// Local design system: a meeting of Twake Calendar inside a message (D769),
// after « Calendar / Event Invitation Card », variant Created, of Library
// Twake: a date tile, the title, when it is, the join of its video
// conference with a copy of its link, and the event in Calendar. The
// location, the attendees and the answers of the mockup are left out: the
// message carries none. Candidate for twake-ui.
import { type ReactElement } from 'react'

import {
  CalendarToday,
  Copy,
  Icon,
  type IconProps
} from '@linagora/twake-icons'
import { Box, Button, Link, Typography } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'
import { modifiedClick } from '../RichText/RichText'
import { Videocam } from '../icons'

export interface MeetingCardProps {
  title: string
  /** The tile: « Nov » and « 12 », in the language of the reader. */
  month: string
  day: string
  /** « When », and the date and hours of the meeting, one line. */
  whenLabel: string
  when: string
  /**
   * The video conference, its label and its copy; null: none. `isService`:
   * the screen vouches for the link (the origin of Meet), which then gets
   * the orange join; any other is a plain link showing its host.
   */
  video: {
    href: string
    label: string
    isService: boolean
    copyLabel: string
    onCopy: () => void
  } | null
  /** The event in Calendar; null: none. */
  calendar: { href: string; label: string } | null
  /**
   * The screen may take the join (a call of Twake Space): true when it did,
   * the link is then not followed. As `onWebLinkClick` of RichText.
   */
  onJoinClick?: (href: string) => boolean
}

/** As wide as a poll: the bubble narrows it in a thread or on a phone. */
const WIDTH = 400
/** The tile of the mockup: a small calendar page. */
const TILE = 50

/**
 * A meeting announced in a message: what the screen gives, drawn as the
 * Figma card, the mobile variant, which fits a bubble at any width.
 *
 * How it works: pure props. The join of a link the screen vouches for is a
 * link opened in a new tab, styled as a button; a plain click first goes to
 * `onJoinClick`, which may keep it in the page (a call window of Twake
 * Space). Any other video link is a plain link, as the one to Calendar, so
 * that a look-alike never looks like the join. The copy is a `ds/IconAction`.
 *
 * Used by: ui/MeetingMessage.
 */
export function MeetingCard({
  title,
  month,
  day,
  whenLabel,
  when,
  video,
  calendar,
  onJoinClick
}: MeetingCardProps): ReactElement {
  return (
    <Box
      data-testid="meeting-card"
      // The bubble is the surface of the card: no grey box of the mockup
      // inside it, whose padding would cost the join its one line on a phone
      sx={{
        mt: 0.5,
        width: WIDTH,
        maxWidth: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 2
      }}
    >
      {/* The tile at the top of the title, however long it runs */}
      <Box
        sx={{ display: 'flex', gap: 2, alignItems: 'flex-start', minWidth: 0 }}
      >
        <DateTile month={month} day={day} />
        <Typography
          variant="h4"
          component="p"
          sx={{ fontWeight: 400, overflowWrap: 'anywhere', minWidth: 0 }}
        >
          {title}
        </Typography>
      </Box>
      {video ? (
        <Box
          sx={{
            // One row: the copy stays beside the link, whose long host
            // wraps instead
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            maxWidth: '100%'
          }}
        >
          {video.isService ? (
            // The orange of the mockup: the warning of the theme, which
            // follows the dark scheme
            <Button
              variant="contained"
              color="warning"
              component="a"
              href={video.href}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="meeting-join"
              startIcon={<Icon icon={Videocam} />}
              sx={{ minWidth: 0, overflowWrap: 'anywhere' }}
              onClick={event => {
                if (!modifiedClick(event) && onJoinClick?.(video.href))
                  event.preventDefault()
              }}
            >
              {video.label}
            </Button>
          ) : (
            // Not through onJoinClick: a link nobody vouches for never
            // opens in the call window of Twake Space
            <CardLink href={video.href} icon={Videocam}>
              {video.label}
            </CardLink>
          )}
          <IconAction
            label={video.copyLabel}
            data-testid="meeting-copy"
            onClick={video.onCopy}
          >
            <Icon icon={Copy} />
          </IconAction>
        </Box>
      ) : null}
      <Box sx={{ display: 'grid', gap: 0.5 }}>
        <Typography variant="caption" color="text.secondary">
          {whenLabel}
        </Typography>
        {/* One element: the hours and the zone read as one line */}
        <Typography variant="body3" component="p">
          {when}
        </Typography>
      </Box>
      {calendar ? (
        <CardLink
          href={calendar.href}
          icon={CalendarToday}
          data-testid="meeting-calendar"
        >
          {calendar.label}
        </CardLink>
      ) : null}
    </Box>
  )
}

/**
 * A link of the card, opened in a new tab: a link, not a text button, so no
 * padding and its icon on the left edge of « When »; 24 px high, the target
 * of WCAG 2.2. The event in Calendar, and a video link nobody vouches for.
 */
function CardLink({
  href,
  icon,
  children,
  'data-testid': testId
}: {
  href: string
  icon: IconProps['icon']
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
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1,
        minHeight: 24,
        minWidth: 0,
        maxWidth: '100%',
        overflowWrap: 'anywhere'
      }}
    >
      <Icon icon={icon} />
      {children}
    </Link>
  )
}

/** The small calendar page of the mockup: the month on a band, the day. */
function DateTile({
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
        display: 'grid',
        gridTemplateRows: '16px 1fr',
        overflow: 'hidden',
        borderRadius: '12px',
        backgroundColor: theme.vars.palette.background.paper,
        boxShadow: 1,
        textAlign: 'center'
      })}
    >
      <Box
        component="span"
        sx={theme => ({
          backgroundColor: theme.vars.palette.warning.main,
          color: theme.vars.palette.warning.contrastText,
          fontSize: 9,
          fontWeight: 600,
          lineHeight: '16px',
          textTransform: 'uppercase'
        })}
      >
        {month}
      </Box>
      <Box
        component="span"
        sx={{ fontSize: 26, fontWeight: 300, lineHeight: '32px' }}
      >
        {day}
      </Box>
    </Box>
  )
}
