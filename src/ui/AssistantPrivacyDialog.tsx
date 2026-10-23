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
 * member decides, how it leaves, and the way without it. In a group or
 * channel in the clear it comes in at once, after the same warning (D367).
 */
export function AssistantPrivacyDialog({
  roomId,
  invitesDirectly = false,
  onClose
}: {
  roomId: string
  /** In at once, no one asked (a group in the clear, D367). */
  invitesDirectly?: boolean
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const invite = useMutation({
    mutationFn: async () => {
      const result = await (
        invitesDirectly
          ? app.assistant.inviteMyAssistant
          : app.assistant.requestMyAssistant
      )?.(roomId, 'pointer')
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
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('chat.assistantPrivacy.title')}
      </ClosableDialogTitle>
      <DialogContent>
        <DialogContentText gutterBottom>
          {t(
            invitesDirectly
              ? 'chat.assistantPrivacy.readsClear'
              : 'chat.assistantPrivacy.reads'
          )}
        </DialogContentText>
        <DialogContentText gutterBottom>
          {t('chat.assistantPrivacy.visible')}
        </DialogContentText>
        {invitesDirectly ? null : (
          <DialogContentText gutterBottom>
            {t('chat.assistantPrivacy.consent')}
          </DialogContentText>
        )}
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
          {t(
            invitesDirectly
              ? 'assistant.invite'
              : 'chat.assistantPrivacy.invite'
          )}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
