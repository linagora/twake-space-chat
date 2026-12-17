import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'
import { usePublicLink } from './usePublicLink'

export function useBroadcastActions({
  roomId,
  canInvite,
  onInvite
}: {
  roomId: string
  canInvite: boolean
  onInvite: () => void
}): ReactElement | undefined {
  const { t } = useI18n()
  const publicLink = usePublicLink(roomId)
  if (!canInvite && !publicLink.link) return undefined
  return (
    <Stack direction="row" gap={1} justify="center" wrap>
      {canInvite ? (
        <Button
          variant="contained"
          data-testid="invite-followers"
          onClick={onInvite}
        >
          {t('chat.inviteFollowers')}
        </Button>
      ) : null}
      {publicLink.link ? (
        <Button
          variant="outlined"
          data-testid="empty-public-link"
          onClick={publicLink.copy}
        >
          {publicLink.isCopied ? t('info.copied') : t('chat.copyPublicLink')}
        </Button>
      ) : null}
    </Stack>
  )
}
