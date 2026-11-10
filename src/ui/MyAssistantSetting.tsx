import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Alert, Button, CircularProgress } from '@linagora/twake-mui'

import { botOf } from '@/domain/bot'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'
import {
  myBotKey,
  useActivateMyAssistant,
  useMyAssistantRoomId,
  useMyBotAnswer,
  useOpenMyAssistant
} from './useMyBot'

/** Whether the settings have anything to offer for the assistant itself. */
export function useHasMyAssistantAction(): boolean {
  const { app } = useChatApp()
  const answer = useMyBotAnswer()
  return (
    (botOf(answer) !== null && app.assistant.openMyAssistant !== null) ||
    (answer === 'not_activated' &&
      app.assistant.activateMyAssistant !== null) ||
    (answer === 'recovery_needed' && app.assistant.recoverMyAssistant !== null)
  )
}

/**
 * Settings › Assistant: opens, activates (D98) or recovers the assistant of
 * the user. Once there is a conversation it sits at the top of the room list;
 * the room list has no button for it (design review V2 of Swann).
 */
export function MyAssistantSetting(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const answer = useMyBotAnswer()
  const roomId = useMyAssistantRoomId()
  const goTo = (id: string): void => {
    void navigate(`/rooms/${encodeURIComponent(id)}`)
  }
  const open = useOpenMyAssistant(goTo)
  const activate = useActivateMyAssistant(goTo)
  const recover = useMutation({
    mutationFn: async () => {
      if (!(await app.assistant.recoverMyAssistant?.()))
        throw new Error('refused')
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: myBotKey(accountKey) })
    }
  })

  return (
    <Stack gap={1} align="start">
      {botOf(answer) && app.assistant.openMyAssistant ? (
        <Button
          variant="contained"
          data-testid="my-assistant-open"
          disabled={open.isPending}
          onClick={() => {
            if (roomId !== null) goTo(roomId)
            else open.mutate()
          }}
        >
          {t('assistant.open')}
        </Button>
      ) : null}
      {answer === 'not_activated' && app.assistant.activateMyAssistant ? (
        <Button
          variant="contained"
          data-testid="my-assistant-activate"
          disabled={activate.isPending}
          onClick={() => {
            activate.mutate()
          }}
        >
          {t('assistant.activate')}
        </Button>
      ) : null}
      {answer === 'recovery_needed' && app.assistant.recoverMyAssistant ? (
        <Button
          variant="contained"
          data-testid="my-assistant-recover"
          disabled={recover.isPending}
          onClick={() => {
            recover.mutate()
          }}
        >
          {t(recover.isError ? 'assistant.recoverFailed' : 'assistant.recover')}
        </Button>
      ) : null}
      {/* ToM takes about 20 s to make a new assistant */}
      {activate.isPending ? (
        <Alert
          severity="info"
          role="status"
          icon={<CircularProgress size={20} color="inherit" aria-hidden />}
          data-testid="my-assistant-activating"
        >
          {t('assistant.activating')}
        </Alert>
      ) : null}
      {activate.isError && answer === 'not_activated' ? (
        <Alert
          severity="error"
          role="alert"
          data-testid="my-assistant-activate-error"
          action={
            <Button
              color="inherit"
              size="small"
              data-testid="my-assistant-activate-retry"
              onClick={() => {
                activate.mutate()
              }}
            >
              {t('common.retry')}
            </Button>
          }
        >
          {t('assistant.activateFailed')}
        </Alert>
      ) : null}
    </Stack>
  )
}
