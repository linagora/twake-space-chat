import { useState, type ReactElement } from 'react'

import { Icon, Key, Lock, Rename, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  CircularProgress,
  Menu,
  Typography
} from '@linagora/twake-mui'

import { type BotAccount } from '@/domain/botAccount'
import { expected } from '@/domain/expected'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import { Stack } from '@/ds/Stack/Stack'

import { BotRow } from './BotRow'
import { useScopeLine } from './useBotScopes'
import type { useBotList } from './useBots'
import { useI18n } from './useI18n'

interface BotActions {
  onIssue: (bot: BotAccount) => void
  onChannels: (bot: BotAccount) => void
  onSuspend: (bot: BotAccount) => void
  onRename: (bot: BotAccount) => void
  onDelete: (bot: BotAccount) => void
}

/**
 * The bots of the owner, one row each, with the « … » menu of the row.
 *
 * Used by: BotsSetting (Settings › Bots).
 */
export function BotList({
  state,
  onSignIn,
  isIssuing,
  issuedUserId,
  ...actions
}: BotActions & {
  state: ReturnType<typeof useBotList>
  onSignIn: () => Promise<void>
  isIssuing: boolean
  issuedUserId: string | undefined
}): ReactElement {
  const { t } = useI18n()
  const scopeLine = useScopeLine()
  const [menu, setMenu] = useState<{ bot: BotAccount; anchor: HTMLElement }>()
  if (!state.data?.ok) {
    return state.isPending ? (
      <Alert
        severity="info"
        role="status"
        icon={<CircularProgress size={20} color="inherit" aria-hidden />}
      >
        {t('bots.loading')}
      </Alert>
    ) : state.data?.error === 'signin_required' ? (
      <Alert
        severity="warning"
        role="alert"
        data-testid="bots-signin"
        action={
          <Button
            color="inherit"
            size="small"
            data-testid="bots-signin-button"
            onClick={() => {
              void onSignIn()
                .then(() => state.refetch())
                .catch(expected('the popup was closed: nothing to read again'))
            }}
          >
            {t('bots.signIn')}
          </Button>
        }
      >
        {t('bots.signInRequired')}
      </Alert>
    ) : (
      <Alert
        severity="error"
        role="alert"
        data-testid="bots-load-error"
        action={
          <Button
            color="inherit"
            size="small"
            data-testid="bots-retry"
            onClick={() => {
              void state.refetch()
            }}
          >
            {t('common.retry')}
          </Button>
        }
      >
        {t('bots.loadFailed')}
      </Alert>
    )
  }
  if (state.data.bots.length === 0) {
    return <Typography>{t('bots.empty')}</Typography>
  }
  return (
    <>
      <Stack component="ul" gap={1.5} data-testid="bots-list">
        {state.data.bots.map(bot => (
          <BotRow
            key={bot.userId}
            bot={bot}
            scopeLine={scopeLine(bot)}
            isIssuing={isIssuing}
            isShowingToken={bot.userId === issuedUserId}
            onConnect={() => {
              actions.onIssue(bot)
            }}
            onChannels={() => {
              actions.onChannels(bot)
            }}
            onMore={anchor => {
              setMenu({ bot, anchor })
            }}
          />
        ))}
      </Stack>
      {menu ? (
        <BotMenu
          {...menu}
          {...actions}
          canIssue={menu.bot.userId !== issuedUserId}
          onClose={() => {
            setMenu(undefined)
          }}
        />
      ) : null}
    </>
  )
}

function BotMenu({
  bot,
  anchor,
  canIssue,
  onClose,
  ...actions
}: BotActions & {
  bot: BotAccount
  anchor: HTMLElement
  canIssue: boolean
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const then = (act: (bot: BotAccount) => void) => (): void => {
    onClose()
    act(bot)
  }
  return (
    <Menu open anchorEl={anchor} onClose={onClose}>
      <MenuAction
        icon={<Icon icon={Rename} size={16} />}
        label={t('bots.rename')}
        data-testid="bot-rename"
        onClick={then(actions.onRename)}
      />
      {canIssue ? (
        <MenuAction
          icon={<Icon icon={Key} size={16} />}
          label={t('bots.newToken')}
          hint={t('bots.newTokenHint')}
          data-testid="bot-new-token"
          onClick={then(actions.onIssue)}
        />
      ) : null}
      <MenuAction
        icon={<Icon icon={Lock} size={16} />}
        label={t('bots.suspend')}
        data-testid="bot-suspend"
        onClick={then(actions.onSuspend)}
      />
      <MenuAction
        icon={<Icon icon={Trash} size={16} />}
        label={t('bots.deleteBot')}
        isDestructive
        data-testid="bot-delete"
        onClick={then(actions.onDelete)}
      />
    </Menu>
  )
}
