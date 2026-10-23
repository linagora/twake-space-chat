// Local design system: a poll inside a message (D54): its question, one
// button per answer (pressed: the answer of the user), the share of the
// votes under each when the results show. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Button, Typography, useTheme } from '@linagora/twake-mui'

import { EASE_OUT } from '../motion'

export interface PollCardAnswer {
  id: string
  text: string
  /** « 3 votes »; null while the results are hidden. */
  votesLabel: string | null
  /** From 0 to 1: the bar under the answer. */
  share: number
  isOwn: boolean
}

export interface PollCardProps {
  question: string
  answers: readonly PollCardAnswer[]
  /** « 5 votes », or that the results wait for the end. */
  summary: string
  /** « Poll ended »; null while open. */
  endedLabel: string | null
  /** Ended, or the user may not vote: the answers are disabled. */
  isVotingClosed: boolean
  /** Why one cannot vote, or what failed; null: nothing to say. */
  note: string | null
  onVote: (answerId: string) => void
  /** « End the poll »; null when the user may not end it. */
  end: { label: string; onClick: () => void } | null
}

export function PollCard({
  question,
  answers,
  summary,
  endedLabel,
  isVotingClosed,
  note,
  onVote,
  end
}: PollCardProps): ReactElement {
  const palette = useTheme().vars.palette
  return (
    <Box
      data-testid="poll"
      sx={{
        mt: 0.5,
        // As wide as the bubble lets it, never wider: narrow in a thread or
        // beside a call
        width: 400,
        maxWidth: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 1
      }}
    >
      <Typography variant="subtitle1" component="p" sx={{ fontWeight: 600 }}>
        {question}
      </Typography>
      <Box
        role="group"
        aria-label={question}
        sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}
      >
        {answers.map(answer => (
          <Box key={answer.id}>
            <Button
              fullWidth
              variant={answer.isOwn ? 'contained' : 'outlined'}
              // The text colour of the page: the primary one fails AA over
              // the hover background
              color={answer.isOwn ? 'primary' : 'inherit'}
              aria-pressed={answer.isOwn}
              disabled={isVotingClosed}
              data-testid="poll-answer"
              onClick={() => {
                onVote(answer.id)
              }}
              sx={{
                justifyContent: 'space-between',
                gap: 1,
                textTransform: 'none',
                textAlign: 'start'
              }}
            >
              <Box
                component="span"
                // A long answer of another client stays three lines, its
                // whole text on hover (D344); the name of the button keeps it
                title={answer.text.length > 100 ? answer.text : undefined}
                sx={{
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden'
                }}
              >
                {answer.text}
              </Box>
              {answer.votesLabel ? (
                <Box
                  component="span"
                  data-testid="poll-votes"
                  sx={{ flexShrink: 0 }}
                >
                  {answer.votesLabel}
                </Box>
              ) : null}
            </Button>
            {answer.votesLabel ? (
              <Box
                aria-hidden
                sx={{
                  mt: 0.5,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: palette.action.hover
                }}
              >
                <Box
                  sx={{
                    height: '100%',
                    borderRadius: 2,
                    // Grows from its start to the new share after a vote
                    // (D34); a poll drawn with the room does not move
                    transform: `scaleX(${String(answer.share)})`,
                    transformOrigin: 'left',
                    transition: `transform 250ms ${EASE_OUT}`,
                    backgroundColor: palette.primary.main
                  }}
                />
              </Box>
            ) : null}
          </Box>
        ))}
      </Box>
      <Typography
        variant="caption"
        color="text.secondary"
        data-testid="poll-summary"
      >
        {endedLabel ? `${endedLabel} · ${summary}` : summary}
      </Typography>
      {note ? (
        <Typography variant="caption" color="text.secondary" role="status">
          {note}
        </Typography>
      ) : null}
      {end ? (
        <Box>
          <Button
            size="small"
            color="inherit"
            data-testid="poll-end"
            onClick={end.onClick}
          >
            {end.label}
          </Button>
        </Box>
      ) : null}
    </Box>
  )
}
