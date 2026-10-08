import { useMutation } from '@tanstack/react-query'
import { useId, useRef, useState, type ReactElement } from 'react'

import { Cross, Icon, Plus } from '@linagora/twake-icons'
import {
  Button,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { MAX_POLL_ANSWERS, MIN_POLL_ANSWERS, readNewPoll } from '@/domain/poll'
import { FlatDialog } from '@/ds/FlatDialog/FlatDialog'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'

/** One field of an answer; `key` keeps its place when another is removed. */
interface AnswerField {
  key: number
  text: string
}

/** A new poll (D54): a question and 2 to 20 answers, one to pick. */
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
  const texts = answers.map(answer => answer.text)
  const isValid = readNewPoll(question, texts) !== null

  const titleId = useId()
  const send = useMutation({
    mutationFn: async () =>
      app.messages.createPoll?.(roomId, question, texts, 'pointer'),
    onSuccess: result => {
      if (!result) return
      onClose()
      if (!result.ok)
        onFailed(t('poll.failed', { reason: describeError(t, result.error) }))
    }
  })

  return (
    <FlatDialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <DialogTitle id={titleId}>{t('poll.title')}</DialogTitle>
      <DialogContent>
        <TextField
          fullWidth
          size="small"
          margin="dense"
          label={t('poll.question')}
          value={question}
          slotProps={{ htmlInput: { 'data-testid': 'poll-question' } }}
          onChange={event => {
            setQuestion(event.target.value)
          }}
        />
        {answers.map((answer, index) => (
          <Stack key={answer.key} direction="row" align="center" gap={1}>
            <TextField
              fullWidth
              size="small"
              margin="dense"
              label={t('poll.answer', { index: index + 1 })}
              value={answer.text}
              slotProps={{ htmlInput: { 'data-testid': 'poll-answer-field' } }}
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
        {answers.length < MAX_POLL_ANSWERS ? (
          <Button
            data-testid="poll-add-answer"
            size="small"
            startIcon={<Icon icon={Plus} />}
            onClick={() => {
              const key = nextKey.current
              nextKey.current += 1
              setAnswers(current => [...current, { key, text: '' }])
            }}
          >
            {t('poll.addAnswer')}
          </Button>
        ) : null}
        {isValid ? null : (
          <Typography variant="body2" color="text.secondary">
            {t('poll.tooFew')}
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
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
    </FlatDialog>
  )
}
