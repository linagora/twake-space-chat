// Local design system: the card that floats over the app with a yes/no
// question of the assistant (a shortcut to its room): avatar, a line of
// context, a bold title, the text, and the buttons. A region, not a status:
// it holds actions. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Button, Typography } from '@linagora/twake-mui'

import { AssistantAvatar } from '../AssistantAvatar/AssistantAvatar'
import { IconAction } from '../IconAction/IconAction'

export function AssistantQuestionCard({
  label,
  context,
  title,
  body,
  yesLabel,
  noLabel,
  openLabel,
  closeLabel,
  failureText,
  isDisabled,
  onAnswer,
  onOpen,
  onClose
}: {
  /** Names the region for screen readers. */
  label: string
  context?: string
  title: string
  /** Absent when the text is hidden (a shared screen). */
  body?: string
  yesLabel: string
  noLabel: string
  openLabel: string
  closeLabel: string
  /** The answer did not go out: said under the buttons, which stay. */
  failureText?: string
  isDisabled: boolean
  onAnswer: (answer: 'yes' | 'no') => void
  onOpen: () => void
  onClose: () => void
}): ReactElement {
  return (
    <Box
      role="region"
      aria-label={label}
      aria-live="polite"
      data-testid="assistant-question-card"
      sx={{
        position: 'fixed',
        top: 16,
        right: 16,
        zIndex: theme => theme.zIndex.snackbar,
        width: 'min(360px, calc(100vw - 32px))',
        display: 'flex',
        gap: 1.5,
        p: 2,
        borderRadius: 2,
        bgcolor: theme => theme.vars.palette.background.paper,
        color: theme => theme.vars.palette.text.primary,
        boxShadow: 6
      }}
    >
      <AssistantAvatar size={32} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        {context ? (
          <Typography
            variant="caption"
            noWrap
            sx={{
              display: 'block',
              color: theme => theme.vars.palette.text.secondary
            }}
          >
            {context}
          </Typography>
        ) : null}
        <Typography variant="subtitle2" noWrap data-testid="question-title">
          {title}
        </Typography>
        {body ? (
          <Typography
            variant="body2"
            data-testid="question-body"
            sx={{
              mt: 0.5,
              display: '-webkit-box',
              WebkitLineClamp: 4,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden'
            }}
          >
            {body}
          </Typography>
        ) : null}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
          {(['yes', 'no'] as const).map(answer => (
            <Button
              key={answer}
              variant="outlined"
              color="inherit"
              size="small"
              // Not `disabled`: the focus stays on the button just pressed
              aria-disabled={isDisabled}
              data-testid={`question-card-${answer}`}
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
          <Button
            size="small"
            data-testid="question-card-open"
            onClick={onOpen}
          >
            {openLabel}
          </Button>
        </Box>
        {failureText ? (
          <Typography variant="caption" color="error" role="alert">
            {failureText}
          </Typography>
        ) : null}
      </Box>
      <IconAction
        label={closeLabel}
        size="small"
        data-testid="question-card-close"
        onClick={onClose}
        sx={{ alignSelf: 'flex-start' }}
      >
        <Icon icon={Cross} />
      </IconAction>
    </Box>
  )
}
