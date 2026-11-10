import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  Typography
} from '@linagora/twake-mui'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * Before the owner of an encrypted direct conversation asks to bring their
 * assistant in (D128, D132): what it will read, who sees it, that the other
 * member decides, how it leaves, and the way without it. Never in the clear,
 * where the listener reads (D553).
 */
export function AssistantPrivacyDialog({
  roomId,
  onClose
}: {
  roomId: string
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const invite = useMutation({
    mutationFn: async () => {
      const result = await app.assistant.requestMyAssistant?.(roomId, 'pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_assistant')
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: chatKeys.members(accountKey, roomId)
      })
      onClose()
    }
  })
  return (
    <Dialog
      data-testid="assistant-privacy-dialog"
      open
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('chat.assistantPrivacy.title')}
      </ClosableDialogTitle>
      <DialogContent>
        <DialogContentText gutterBottom>
          {t('chat.assistantPrivacy.reads')}
        </DialogContentText>
        <DialogContentText gutterBottom>
          {t('chat.assistantPrivacy.visible')}
        </DialogContentText>
        <DialogContentText gutterBottom>
          {t('chat.assistantPrivacy.consent')}
        </DialogContentText>
        <DialogContentText>
          {t('chat.assistantPrivacy.alternative', {
            action: t('chat.askAssistant')
          })}
        </DialogContentText>
        {invite.isError ? (
          <Typography variant="body2" color="error" role="alert">
            {t('chat.actionFailed', {
              reason: describeError(t, invite.error.message)
            })}
          </Typography>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          data-testid="assistant-privacy-invite"
          disabled={invite.isPending}
          onClick={() => {
            invite.mutate()
          }}
        >
          {t('chat.assistantPrivacy.invite')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
