import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'
import { usePublicLink } from './usePublicLink'

/**
 * The buttons under an empty broadcast channel, framed or not: invite its
 * followers, copy the link of its public page.
 *
 * How it works: reads the public link of the room (`usePublicLink`) and
 * returns the row of buttons, or `undefined` when there is none to show. It
 * is a hook, not a component, because the empty card is laid out wider when
 * it has an action (`EmptyConversation` tests `action !== undefined`): an
 * element that renders nothing would still widen it.
 *
 * Used by: ChatPane (the empty broadcast channel).
 */
export function useBroadcastActions({
  roomId,
  canInvite,
  onInvite
}: {
  roomId: string
  /** The user may invite (`permissions.canInvite`). */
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
      {/* The page of the channel for people without an account (D112) */}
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
