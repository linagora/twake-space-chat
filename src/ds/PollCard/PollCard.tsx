import { type ReactElement, type ReactNode } from 'react'

import { Box, Button, Typography, useTheme } from '@linagora/twake-mui'

import { EASE_OUT } from '../motion'

interface PollCardAnswer {
  id: string
  text: string
  votesLabel: string | null
  voters?: { faces: readonly ReactNode[]; label: string }
  share: number
  isOwn: boolean
}

export interface PollCardProps {
  question: string
  answers: readonly PollCardAnswer[]
  summary: string
  endedLabel: string | null
  isVotingClosed: boolean
  note: string | null
  onVote: (answerId: string) => void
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
        width: 400,
        maxWidth: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 1
      }}
    >
      <Typography
        variant="subtitle1"
        component="p"
        sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}
      >
        {question}
      </Typography>
      <Box
        role="group"
        aria-label={question}
        sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}
      >
        {answers.map(answer => (
          <Button
            key={answer.id}
            fullWidth
            variant="outlined"
            color={answer.isOwn ? 'primary' : 'inherit'}
            aria-pressed={answer.isOwn}
            disabled={isVotingClosed}
            data-testid="poll-answer"
            onClick={() => {
              onVote(answer.id)
            }}
            sx={{
              position: 'relative',
              overflow: 'hidden',
              justifyContent: 'space-between',
              gap: 1,
              textTransform: 'none',
              textAlign: 'start',
              ...(answer.isOwn
                ? {
                    color: palette.common.white,
                    backgroundColor: palette.primary.main,
                    // eslint-disable-next-line no-restricted-syntax -- D634: the hover of the own answer is its colour at rest, MUI's own would turn it grey
                    '&:hover': { backgroundColor: palette.primary.main },
                    '&.Mui-disabled': {
                      color: palette.common.white,
                      backgroundColor: palette.primary.main,
                      borderColor: palette.primary.main
                    }
                  }
                : {
                    color: 'text.primary',
                    '&.Mui-disabled': { color: 'text.primary' }
                  })
            }}
          >
            <Box
              component="span"
              aria-hidden
              sx={{
                position: 'absolute',
                inset: 0,
                transform: `scaleX(${String(
                  answer.votesLabel ? answer.share : answer.isOwn ? 1 : 0
                )})`,
                transformOrigin: 'left',
                transition: `transform 250ms ${EASE_OUT}`,
                backgroundColor: answer.isOwn
                  ? palette.primary.dark
                  : `color-mix(in srgb, ${palette.primary.main} 20%, transparent)`
              }}
            />
            <Box
              component="span"
              title={answer.text.length > 100 ? answer.text : undefined}
              sx={{
                position: 'relative',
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
                sx={{
                  position: 'relative',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75
                }}
              >
                {answer.voters && answer.voters.faces.length > 0 ? (
                  <Box
                    component="span"
                    role="img"
                    aria-label={answer.voters.label}
                    data-testid="poll-voters"
                    sx={{
                      display: 'flex',
                      '& > *': {
                        borderRadius: '50%',
                        boxShadow: `0 0 0 1.5px ${palette.background.paper}`
                      },
                      '& > * + *': { ml: '-5px' }
                    }}
                  >
                    {answer.voters.faces.slice(0, 3)}
                  </Box>
                ) : null}
                <span data-testid="poll-votes">{answer.votesLabel}</span>
              </Box>
            ) : null}
          </Button>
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
