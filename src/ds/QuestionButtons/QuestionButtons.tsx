// Local design system: « Yes » and « No » under a message that asks a
// yes/no question, and a line to send the answer again when it did not go
// out. Candidate for twake-ui.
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
  /** Names the group for screen readers. */
  label: string
  yesLabel: string
  noLabel: string
  /** An answer is on its way, or failed and waits for its retry. */
  isDisabled: boolean
  /** The answer did not go out: what to say, and how to send it again. */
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
            // The text colour of the page: the primary one fails AA over
            // the background of a bubble
            color="inherit"
            size="small"
            // Not `disabled`: the button just pressed would lose the focus
            // of the keyboard (WCAG 2.4.3); a press while it waits does
            // nothing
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
          <Button size="small" onClick={failure.onRetry}>
            {failure.retryLabel}
          </Button>
        </Box>
      ) : null}
    </Box>
  )
}
