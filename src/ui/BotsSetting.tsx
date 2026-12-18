import { useState, type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { type ChatApp } from '@/app/createChatApp'
import {
  BOT_QUOTA,
  type BotAccount,
  type BotOutcome,
  type BotCredentials
} from '@/domain/botAccount'
import { SettingHelper } from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { IdentityAlert, NoticeAlert } from './BotAlerts'
import { CreateBotDialog, DeleteBotDialog, RenameBotDialog } from './BotDialogs'
import { BotList } from './BotList'
import { BotScopeDialog } from './BotScopeDialog'
import { BotTokenDialog } from './BotTokenDialog'
import { useChatApp } from './chatAppContext'
import { useBotActions } from './useBotActions'
import { useBotList } from './useBots'
import { useI18n } from './useI18n'

export interface BotSupervision extends Partial<BotCredentials> {
  userId: string
}

type Supervise = (
  supervision: BotSupervision
) => Promise<{ ok: true } | { ok: false; error: string }>

interface FailedIdentity {
  bot: BotAccount
  supervision: BotSupervision
  error?: string
}

type Dialog =
  | { kind: 'create' }
  | { kind: 'rename' | 'delete' | 'channels'; bot: BotAccount }

export function BotsSetting({
  homeserverUrl,
  hasFreeAccountSlot = () => true,
  onForget,
  onSignIn,
  onSupervise
}: {
  homeserverUrl: string
  hasFreeAccountSlot?: () => boolean
  onForget?: (userId: string) => Promise<void>
  onSignIn: () => Promise<void>
  onSupervise: Supervise
}): ReactElement | null {
  const { app } = useChatApp()
  return app.bots ? (
    <BotsPanel
      bots={app.bots}
      homeserverUrl={homeserverUrl}
      hasFreeAccountSlot={hasFreeAccountSlot}
      onForget={onForget}
      onSignIn={onSignIn}
      onSupervise={onSupervise}
    />
  ) : null
}

function BotsPanel({
  bots,
  homeserverUrl,
  hasFreeAccountSlot,
  onForget,
  onSignIn,
  onSupervise
}: {
  bots: NonNullable<ChatApp['bots']>
  homeserverUrl: string
  hasFreeAccountSlot: () => boolean
  onForget: ((userId: string) => Promise<void>) | undefined
  onSignIn: () => Promise<void>
  onSupervise: Supervise
}): ReactElement {
  const { t } = useI18n()
  const list = useBotList()
  const actions = useBotActions(bots)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [failed, setFailed] = useState<FailedIdentity | null>(null)
  const { issued, notice } = actions
  const supervise = async (next: FailedIdentity): Promise<void> => {
    setFailed(null)
    const result = await onSupervise(next.supervision)
    if (result.ok) actions.issue(next.bot, { identityReady: true })
    else setFailed({ ...next, error: result.error })
  }
  const count = list.data?.ok ? list.data.bots.length : 0
  const isFull = count >= BOT_QUOTA

  return (
    <Stack gap={2} data-testid="bots-settings">
      <Stack direction="row" gap={2} wrap justify="space-between" align="start">
        <SettingHelper>{t('bots.help')}</SettingHelper>
        <Button
          variant="contained"
          data-testid="bot-create"
          disabled={isFull}
          onClick={() => {
            setDialog({ kind: 'create' })
          }}
        >
          {t('bots.create')}
        </Button>
      </Stack>
      {issued ? (
        <BotTokenDialog
          bot={issued.bot}
          credentials={issued.credentials}
          homeserverUrl={homeserverUrl}
          onClose={actions.forgetToken}
        />
      ) : null}
      {notice ? <NoticeAlert notice={notice} /> : null}
      {failed ? (
        <IdentityAlert
          error={failed.error}
          onRetry={() => {
            void supervise(failed)
          }}
        />
      ) : null}
      <BotList
        state={list}
        onSignIn={onSignIn}
        isIssuing={actions.isIssuing}
        issuedUserId={issued?.bot.userId}
        onChannels={bot => {
          setDialog({ kind: 'channels', bot })
        }}
        onIssue={bot => {
          void supervise({ bot, supervision: { userId: bot.userId } })
        }}
        onSuspend={actions.suspend}
        onRename={bot => {
          setDialog({ kind: 'rename', bot })
        }}
        onDelete={bot => {
          setDialog({ kind: 'delete', bot })
        }}
      />
      {isFull ? (
        <SettingHelper>{t('bots.quota', { max: BOT_QUOTA })}</SettingHelper>
      ) : null}
      <BotDialogHost
        bots={bots}
        hasFreeAccountSlot={hasFreeAccountSlot}
        onForget={onForget}
        dialog={dialog}
        actions={actions}
        onSupervise={supervise}
        onClose={() => {
          setDialog(null)
        }}
      />
    </Stack>
  )
}

type Actions = ReturnType<typeof useBotActions>
type Bots = NonNullable<ChatApp['bots']>

function BotDialogHost({
  bots,
  hasFreeAccountSlot,
  onForget,
  dialog,
  actions,
  onSupervise,
  onClose
}: {
  bots: Bots
  hasFreeAccountSlot: () => boolean
  onForget: ((userId: string) => Promise<void>) | undefined
  dialog: Dialog | null
  actions: Actions
  onSupervise: (next: FailedIdentity) => Promise<void>
  onClose: () => void
}): ReactElement | null {
  const { settle } = actions
  if (!dialog) return null
  if (dialog.kind === 'create') {
    return (
      <CreateBotDialog
        onClose={onClose}
        onCreate={async input => {
          if (!hasFreeAccountSlot()) {
            return { ok: false, error: 'no_account_slot' }
          }
          const created = await settle(bots.create(input, 'pointer'))
          if (created.ok) {
            void onSupervise({
              bot: { userId: created.userId, name: input.name },
              supervision: { userId: created.userId, ...created.supervision }
            })
          }
          return created
        }}
      />
    )
  }
  const { bot } = dialog
  if (dialog.kind === 'channels') {
    return <BotScopeDialog bot={bot} bots={bots} onClose={onClose} />
  }
  return dialog.kind === 'rename' ? (
    <RenameBotDialog
      bot={bot}
      onClose={onClose}
      onRename={name => settle(bots.rename(bot.userId, name, 'pointer'))}
    />
  ) : (
    <DeleteBotDialog
      bot={bot}
      onClose={onClose}
      onDelete={() => deleteBot(bots, actions, bot, onForget)}
    />
  )
}

async function deleteBot(
  bots: Bots,
  actions: Actions,
  bot: BotAccount,
  onForget: ((userId: string) => Promise<void>) | undefined
): Promise<BotOutcome> {
  // Forget first: once the server removes the account its sync gets a 401,
  // which the session machine would show as a sign-out banner.
  await onForget?.(bot.userId)
  const outcome = await actions.settle(bots.remove(bot.userId, 'pointer'))
  if (!outcome.ok) return outcome
  if (actions.issued?.bot.userId === bot.userId) actions.forgetToken()
  return outcome
}
