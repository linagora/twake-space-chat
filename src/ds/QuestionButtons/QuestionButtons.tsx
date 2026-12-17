import { type ReactElement } from 'react'

import { Box, Button, Typography } from '@linagora/twake-mui'

export function QuestionButtons({
  label,
  yesLabel,
  noLabel,
  isDisabled,
  failure,
  onAnswer
}: {
  label: string
  yesLabel: string
  noLabel: string
  isDisabled: boolean
  failure: { text: string; retryLabel: string; onRetry: () => void } | null
  onAnswer: (answer: 'yes' | 'no') => void
}): ReactElement {
  return (
    <Box
      data-testid="question-answers"
      sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 1 }}
    >
      <Box
        role="group"
        aria-label={label}
        sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}
      >
        {(['yes', 'no'] as const).map(answer => (
          <Button
            key={answer}
            variant="outlined"
            aria-disabled={isDisabled}
            data-testid={`question-${answer}`}
            onClick={() => {
              if (!isDisabled) onAnswer(answer)
            }}
            sx={{
              '&[aria-disabled="true"]': {
                opacity: theme => theme.palette.action.disabledOpacity
              }
            }}
          >
            {answer === 'yes' ? yesLabel : noLabel}
          </Button>
        ))}
      </Box>
      {failure ? (
        <Box
          data-testid="question-failed"
          sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
        >
          <Typography variant="caption" color="error" role="alert">
            {failure.text}
          </Typography>
          <Button
            size="small"
            data-testid="question-retry"
            onClick={failure.onRetry}
          >
            {failure.retryLabel}
          </Button>
        </Box>
      ) : null}
    </Box>
  )
}
