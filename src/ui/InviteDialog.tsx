import { useId, useMemo, type ReactElement } from 'react'

import { Check, Copy, Icon, Share } from '@linagora/twake-icons'
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  Typography
} from '@linagora/twake-mui'

import { userPermalink } from '@/domain/permalink'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { QrCode } from '@/ds/QrCode/QrCode'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'

/**
 * « Invite a friend » (D257): the personal link of the user, the matrix.to
 * link to a conversation with them, as a QR code to scan, a text to copy
 * and, where the browser has it, the sharing of the system.
 */
export function InviteDialog({
  onClose
}: {
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, userId } = useChatApp()
  const titleId = useId()
  const link = userPermalink(userId)
  const bytes = useMemo(() => new TextEncoder().encode(link), [link])
  const { isCopied, isRefused, copy } = useCopy()
  // Not in every browser (Firefox desktop): the button is then absent
  const canShare = typeof navigator.share === 'function'

  const share = async (): Promise<void> => {
    try {
      await navigator.share({ title: t('contacts.shareText'), url: link })
    } catch {
      // The sheet was closed without choosing
      return
    }
    app.tracking.trackUiAction({ name: 'invite_link_shared', input: 'pointer' })
  }

  const copyLink = async (): Promise<void> => {
    if (await copy(link)) {
      app.tracking.trackUiAction({
        name: 'invite_link_copied',
        input: 'pointer'
      })
    }
  }

  return (
    <Dialog
      data-testid="invite-friend-dialog"
      open
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('contacts.inviteFriend')}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack gap={2} align="center" data-testid="invite-dialog">
          <Typography variant="body2" color="text.secondary">
            {t('contacts.inviteIntro')}
          </Typography>
          <QrCode data={bytes} label={t('contacts.qrLabel')} />
          <Typography variant="body2" data-testid="invite-link">
            {link}
          </Typography>
          <LiveStatus text={isCopied ? t('info.copied') : ''} />
          {isRefused ? (
            <Typography role="alert" variant="body2">
              {t('profileSettings.copyRefused')}
            </Typography>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          data-testid="invite-copy"
          startIcon={<Icon icon={isCopied ? Check : Copy} />}
          onClick={() => {
            void copyLink()
          }}
        >
          {isCopied ? t('info.copied') : t('contacts.copyLink')}
        </Button>
        {canShare ? (
          <Button
            variant="contained"
            data-testid="invite-share"
            startIcon={<Icon icon={Share} />}
            onClick={() => {
              void share()
            }}
          >
            {t('contacts.share')}
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  )
}
