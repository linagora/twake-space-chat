import { useMutation } from '@tanstack/react-query'
import { useId, useRef, useState, type ReactElement } from 'react'

import { Cross, Icon, Plus } from '@linagora/twake-icons'
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  FormControl,
  FormLabel,
  TextField,
  Typography
} from '@linagora/twake-mui'

import {
  MAX_POLL_ANSWERS,
  MAX_POLL_TEXT_LENGTH,
  MIN_POLL_ANSWERS,
  readNewPoll
} from '@/domain/poll'
import { DialogHeader } from '@/ds/DialogHeader/DialogHeader'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'
import { ToggleRow } from '@/ds/ToggleRow/ToggleRow'
import { Poll } from '@/ds/icons'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'

/** One field of an answer; `key` keeps its place when another is removed. */
interface AnswerField {
  key: number
  text: string
}

/** « 132/150 » under a field close to the cap (D344); nothing before. */
function lengthHint(text: string): string | undefined {
  return text.length >= MAX_POLL_TEXT_LENGTH - 20
    ? `${String(text.length)}/${String(MAX_POLL_TEXT_LENGTH)}`
    : undefined
}

/**
 * A new poll (D54, Figma « New poll »): a question, 2 to 20 options, one to
 * pick or several.
 */
export function PollDialog({
  roomId,
  onClose,
  onFailed
}: {
  roomId: string
  onClose: () => void
  /** What went wrong, in words, once the dialog is closed. */
  onFailed: (problem: string) => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const nextKey = useRef(MIN_POLL_ANSWERS)
  const [question, setQuestion] = useState('')
  const [answers, setAnswers] = useState<AnswerField[]>(() =>
    Array.from({ length: MIN_POLL_ANSWERS }, (_, key) => ({ key, text: '' }))
  )
  const [isMultiple, setIsMultiple] = useState(false)
  const texts = answers.map(answer => answer.text)
  const isValid = readNewPoll(question, texts) !== null

  const titleId = useId()
  const questionId = useId()
  const send = useMutation({
    mutationFn: async () =>
      app.messages.createPoll?.(roomId, question, texts, isMultiple, 'pointer'),
    onSuccess: result => {
      if (!result) return
      onClose()
      if (!result.ok)
        onFailed(t('poll.failed', { reason: describeError(t, result.error) }))
    }
  })

  return (
    <Dialog
      open
      fullWidth
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <DialogHeader
        icon={<Icon icon={Poll} size={20} />}
        title={t('poll.title')}
        titleId={titleId}
        subtitle={t('poll.subtitle')}
        closeLabel={t('common.close')}
        onClose={onClose}
      />
      <DialogContent dividers>
        <Stack gap={1}>
          <Typography
            component="label"
            htmlFor={questionId}
            variant="body2"
            color="text.secondary"
          >
            {t('poll.question')}
          </Typography>
          <TextField
            fullWidth
            size="small"
            placeholder={t('poll.questionPlaceholder')}
            value={question}
            helperText={lengthHint(question)}
            slotProps={{
              htmlInput: {
                id: questionId,
                maxLength: MAX_POLL_TEXT_LENGTH,
                'data-testid': 'poll-question'
              }
            }}
            onChange={event => {
              setQuestion(event.target.value)
            }}
          />
          <FormControl component="fieldset">
            <FormLabel component="legend">{t('poll.options')}</FormLabel>
            <Stack gap={1}>
              {answers.map((answer, index) => (
                <Stack key={answer.key} direction="row" align="center" gap={1}>
                  <TextField
                    fullWidth
                    size="small"
                    placeholder={t('poll.answer', { index: index + 1 })}
                    value={answer.text}
                    helperText={lengthHint(answer.text)}
                    slotProps={{
                      htmlInput: {
                        maxLength: MAX_POLL_TEXT_LENGTH,
                        'aria-label': t('poll.answer', { index: index + 1 }),
                        'data-testid': 'poll-answer-field'
                      }
                    }}
                    onChange={event => {
                      const text = event.target.value
                      setAnswers(current =>
                        current.map(field =>
                          field.key === answer.key ? { ...field, text } : field
                        )
                      )
                    }}
                  />
                  {answers.length > MIN_POLL_ANSWERS ? (
                    <IconAction
                      label={t('poll.removeAnswer', { index: index + 1 })}
                      onClick={() => {
                        setAnswers(current =>
                          current.filter(field => field.key !== answer.key)
                        )
                      }}
                    >
                      <Icon icon={Cross} />
                    </IconAction>
                  ) : null}
                </Stack>
              ))}
            </Stack>
          </FormControl>
          {answers.length < MAX_POLL_ANSWERS ? (
            <Box>
              <Button
                data-testid="poll-add-answer"
                size="small"
                startIcon={<Icon icon={Plus} size={16} />}
                onClick={() => {
                  const key = nextKey.current
                  nextKey.current += 1
                  setAnswers(current => [...current, { key, text: '' }])
                }}
              >
                {t('poll.addAnswer')}
              </Button>
            </Box>
          ) : null}
          <ToggleRow
            label={t('poll.multiple')}
            checked={isMultiple}
            data-testid="poll-multiple"
            onChange={setIsMultiple}
          />
          {isValid ? null : (
            <Typography variant="caption" color="text.secondary">
              {t('poll.tooFew')}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          data-testid="poll-submit"
          disabled={!isValid || send.isPending}
          onClick={() => {
            send.mutate()
          }}
        >
          {t('poll.submit')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
