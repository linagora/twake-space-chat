import { useId, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle
} from '@linagora/twake-mui'

import { useI18n } from './useI18n'

/**
 * What the assistant may do in an encrypted direct conversation (D74,
 * D125): never invited nor reading on its own, one message at a time on
 * request only.
 */
export function AssistantPrivacyDialog({
  onClose
}: {
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <DialogTitle id={titleId}>{t('chat.assistantPrivacy.title')}</DialogTitle>
      <DialogContent>
        <DialogContentText gutterBottom>
          {t('chat.assistantPrivacy.encrypted')}
        </DialogContentText>
        <DialogContentText>
          {t('chat.assistantPrivacy.ask', {
            action: t('chat.askAssistant')
          })}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          data-testid="assistant-privacy-close"
          onClick={onClose}
        >
          {t('chat.assistantPrivacy.close')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
