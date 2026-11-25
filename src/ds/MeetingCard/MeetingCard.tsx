// Local design system: a meeting of Twake Calendar inside a message (D769),
// redrawn after design « B modified » chosen by Clément (meeting card v2,
// D775): a band tinted with the yellow-orange of Calendar holding the date
// tile, the title and when it is; under it who is invited, the join of its
// video conference with a copy of its link, « Yes | No » for an invited
// reader, and the event in Calendar. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Check, Copy, Cross, Icon } from '@linagora/twake-icons'
import { Box, Button, Typography } from '@linagora/twake-mui'

import { AvatarStack } from '../AvatarStack/AvatarStack'
import { IconAction } from '../IconAction/IconAction'
import { modifiedClick } from '../RichText/modifiedClick'
import { Videocam } from '../icons'
import { visuallyHidden } from '../visuallyHidden'
import { CardLink, DateTile } from './MeetingCardParts'

export interface MeetingCardProps {
  title: string
  /** The tile: « Nov » and « 12 », in the language of the reader. */
  month: string
  day: string
  /** « When », for screen readers, and the day and hours, one short line. */
  whenLabel: string
  when: string
  /** The zone of those hours, on its own line; null or absent: none. */
  zone?: string | null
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
  /**
   * Who is invited: an avatar each, drawn by the screen, and their count
   * (« 2 participants »); no row when nobody is listed.
   */
  attendees?: { avatars: readonly ReactNode[]; label: string }
  /** « Yes » and « No » of an invited reader; absent: not offered. */
  answers?: {
    /** Names the pair for screen readers. */
    label: string
    yesLabel: string
    noLabel: string
    onAnswer: (answer: 'yes' | 'no') => void
  }
}

/** As wide as a poll: the bubble narrows it in a thread or on a phone. */
const WIDTH = 400
/** The avatars drawn; the count says the rest. */
const MAX_FACES = 5

/**
 * A meeting announced in a message: what the screen gives, drawn as design
 * B, which fits a bubble at any width (320 px on a phone).
 *
 * How it works: pure props. The join of a link the screen vouches for is a
 * link opened in a new tab, styled as a button the width of the card; a
 * plain click first goes to `onJoinClick`, which may keep it in the page (a
 * call window of Twake Space). Any other video link is a plain link, as the
 * one to Calendar, so that a look-alike never looks like the join. The copy
 * is a `ds/IconAction`. The tint follows the dark scheme (`theme.vars`).
 *
 * Used by: ui/MeetingMessage.
 */
export function MeetingCard({
  title,
  month,
  day,
  whenLabel,
  when,
  zone,
  video,
  calendar,
  onJoinClick,
  attendees,
  answers
}: MeetingCardProps): ReactElement {
  return (
    <Box
      data-testid="meeting-card"
      sx={theme => ({
        mt: 0.5,
        width: WIDTH,
        maxWidth: '100%',
        overflow: 'hidden',
        borderRadius: 2,
        border: `1px solid ${theme.vars.palette.divider}`,
        backgroundColor: theme.vars.palette.background.paper
      })}
    >
      {/* The tile at the top of the title, however long it runs */}
      <Box
        sx={theme => ({
          display: 'flex',
          gap: 1.5,
          alignItems: 'flex-start',
          p: 1.75,
          // A tint of the orange, pale on light, deep on dark: the light
          // of the palette is a strong yellow that glares on both
          backgroundColor: theme.alpha(theme.vars.palette.warning.main, 0.16)
        })}
      >
        <DateTile month={month} day={day} />
        <Box sx={{ display: 'grid', gap: 0.5, minWidth: 0 }}>
          <Typography
            component="p"
            // 16 px semibold, as the mockup: not a heading of the theme
            sx={{
              fontSize: 16,
              fontWeight: 600,
              lineHeight: 1.3,
              overflowWrap: 'anywhere'
            }}
          >
            {title}
          </Typography>
          <Box component="span" sx={visuallyHidden}>
            {whenLabel}
          </Box>
          {/* The day and the hours; the zone has its line below */}
          <Typography variant="body3" component="p">
            {when}
          </Typography>
          {zone ? (
            <Typography
              variant="caption"
              component="p"
              sx={theme => ({
                // The band's secondary colour: the deep orange, its light
                // on the dark scheme (the mockup tints it)
                color: theme.vars.palette.warning.dark,
                ...theme.applyStyles('dark', {
                  color: theme.vars.palette.warning.light
                })
              })}
            >
              {zone}
            </Typography>
          ) : null}
        </Box>
      </Box>
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1.25,
          px: 2,
          py: 1.5
        }}
      >
        {attendees && attendees.avatars.length > 0 ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <AvatarStack isFlush>
              {attendees.avatars.slice(0, MAX_FACES)}
            </AvatarStack>
            <Typography variant="body3" color="text.secondary">
              {attendees.label}
            </Typography>
          </Box>
        ) : null}
        {video ? <VideoRow video={video} onJoinClick={onJoinClick} /> : null}
        {answers ? <Answers answers={answers} /> : null}
        {calendar ? (
          <CardLink
            href={calendar.href}
            data-testid="meeting-calendar"
            isCentred
          >
            {calendar.label}
          </CardLink>
        ) : null}
      </Box>
    </Box>
  )
}

/** The join, or a plain link nobody vouches for, and the copy beside it. */
function VideoRow({
  video,
  onJoinClick
}: Pick<MeetingCardProps, 'onJoinClick'> & {
  video: NonNullable<MeetingCardProps['video']>
}): ReactElement {
  return (
    <Box
      sx={{
        // One row: the copy stays beside the link, whose long host wraps
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        maxWidth: '100%'
      }}
    >
      {video.isService ? (
        // The orange of Calendar: the warning of the theme, which follows
        // the dark scheme
        <Button
          variant="contained"
          color="warning"
          component="a"
          href={video.href}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="meeting-join"
          startIcon={<Icon icon={Videocam} />}
          // One line (a label of one or two words): on a phone the space
          // of « Tham gia » broke it in two at 196 px, the bubble of 320 px
          sx={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap' }}
          onClick={event => {
            if (!modifiedClick(event) && onJoinClick?.(video.href))
              event.preventDefault()
          }}
        >
          {video.label}
        </Button>
      ) : (
        // Not through onJoinClick: a link nobody vouches for never opens
        // in the call window of Twake Space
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
  )
}

/**
 * « Yes | No »: one control of two halves, one border and a divider between,
 * named as a group; each half a text button of the theme.
 */
function Answers({
  answers
}: {
  answers: NonNullable<MeetingCardProps['answers']>
}): ReactElement {
  return (
    <Box
      role="group"
      aria-label={answers.label}
      data-testid="meeting-answers"
      sx={theme => ({
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        overflow: 'hidden',
        borderRadius: 1.25,
        border: `1px solid ${theme.vars.palette.divider}`
      })}
    >
      {(['yes', 'no'] as const).map(answer => (
        <Button
          key={answer}
          variant="text"
          color="inherit"
          data-testid={`meeting-${answer}`}
          startIcon={<Icon icon={answer === 'yes' ? Check : Cross} />}
          sx={theme => ({
            borderRadius: 0,
            ...(answer === 'yes' && {
              borderRight: `1px solid ${theme.vars.palette.divider}`
            })
          })}
          onClick={() => {
            answers.onAnswer(answer)
          }}
        >
          {answer === 'yes' ? answers.yesLabel : answers.noLabel}
        </Button>
      ))}
    </Box>
  )
}
