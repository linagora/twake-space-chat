import { type ReactElement, type ReactNode } from 'react'

import { Check, Copy, Cross, Icon } from '@linagora/twake-icons'
import { Box, Button, Typography } from '@linagora/twake-mui'

import { AvatarStack } from '../AvatarStack/AvatarStack'
import { IconAction } from '../IconAction/IconAction'
import { Videocam } from '../icons'
import { rem } from '../rem'
import { visuallyHidden } from '../visuallyHidden'
import { CardLink, DateTile, JoinLink } from './MeetingCardParts'

export interface MeetingCardProps {
  title: string
  month: string
  day: string
  whenLabel: string
  when: string
  zone?: string | null
  video: {
    href: string
    label: string
    isService: boolean
    copyLabel: string
    onCopy: () => void
  } | null
  calendar: { href: string; label: string } | null
  onJoinClick?: (href: string) => boolean
  attendees?: { avatars: readonly ReactNode[]; label: string }
  answers?: {
    label: string
    yesLabel: string
    noLabel: string
    onAnswer: (answer: 'yes' | 'no') => void
  }
}

const WIDTH = 400
const MAX_FACES = 5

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
      <Box
        sx={theme => ({
          display: 'flex',
          gap: 1.5,
          alignItems: 'flex-start',
          p: 1.75,
          backgroundColor: theme.alpha(theme.vars.palette.warning.main, 0.16)
        })}
      >
        <DateTile month={month} day={day} />
        <Box sx={{ display: 'grid', gap: 0.5, minWidth: 0 }}>
          <Typography
            component="p"
            dir="auto"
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
          <Typography variant="body3" component="p">
            {when}
          </Typography>
          {zone ? (
            <Typography
              variant="caption"
              component="p"
              sx={theme => ({
                fontSize: rem(10.8),
                lineHeight: '14.22px',
                fontWeight: 500,
                letterSpacing: '0.5px',
                color: theme.vars.palette.text.primary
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

function VideoRow({
  video,
  onJoinClick
}: Pick<MeetingCardProps, 'onJoinClick'> & {
  video: NonNullable<MeetingCardProps['video']>
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        maxWidth: '100%'
      }}
    >
      {video.isService ? (
        <JoinLink
          href={video.href}
          onJoinClick={onJoinClick}
          isWide
          data-testid="meeting-join"
        >
          {video.label}
        </JoinLink>
      ) : (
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
