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
import { BotTokenPanel } from './BotTokenPanel'
import { useChatApp } from './chatAppContext'
import { useBotActions } from './useBotActions'
import { useBotList } from './useBots'
import { useI18n } from './useI18n'

/**
 * The credentials of the device `SUPERVISION` of a bot just created, or the
 * id alone of a bot that exists (D946).
 */
export interface BotSupervision extends Partial<BotCredentials> {
  userId: string
}

/** What Chat answers once the account of a new bot is set up (D946). */
type Supervise = (
  supervision: BotSupervision
) => Promise<{ ok: true } | { ok: false; error: string }>

/** A bot to supervise before its token: if that failed, « Retry » runs it again. */
interface FailedIdentity {
  bot: BotAccount
  supervision: BotSupervision
  error?: string
}

type Dialog =
  { kind: 'create' } | { kind: 'rename' | 'delete'; bot: BotAccount }

/**
 * Settings › Bots (D946): the bot accounts of the user, one per AI agent.
 * Creating one hands its supervision credentials to `onSupervise` (Chat adds
 * the bot as an account of its own to read it); the agent gets its token
 * here, once, never stored. The list is the query `bots`, read again after
 * each action. Nothing shows without the side service (`app.bots` null).
 *
 * Used by: SettingsScreen.
 *
 * @param homeserverUrl What the agent connects to, in its environment block.
 */
export function BotsSetting({
  homeserverUrl,
  hasFreeAccountSlot = () => true,
  onForget,
  onSignIn,
  onSupervise
}: {
  homeserverUrl: string
  /** Chat holds 5 accounts at most (D373): a bot is one more (D946). */
  hasFreeAccountSlot?: () => boolean
  /** A bot was deleted: its account leaves this browser too (D946). */
  onForget?: (userId: string) => Promise<void>
  /** Signs in at the Twake SSO in a popup; rejects when it is closed. */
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
  // The agent gets its token only once the identity of the bot is set up
  const supervise = async (next: FailedIdentity): Promise<void> => {
    setFailed(null)
    const result = await onSupervise(next.supervision)
    if (result.ok) actions.issue(next.bot, { identityReady: true })
    else setFailed({ ...next, error: result.error })
  }
  const count = list.data?.ok ? list.data.bots.length : 0
  const isFull = count >= BOT_QUOTA

  return (
    <Stack gap={2} align="start" data-testid="bots-settings">
      <SettingHelper>{t('bots.help')}</SettingHelper>
      {issued ? (
        <BotTokenPanel
          bot={issued.bot}
          credentials={issued.credentials}
          homeserverUrl={homeserverUrl}
          isBusy={actions.isIssuing}
          onRegenerate={() => {
            actions.issue(issued.bot)
          }}
          onDone={actions.forgetToken}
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

/** The dialog of the moment: create, rename or delete. */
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
          // Refused before the side service is asked: a bot made there with
          // no account to supervise it here could never get its token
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

/**
 * Deletes a bot at the side service, then drops what it left here: its token
 * panel, and its supervised account, only for a deletion that happened.
 */
async function deleteBot(
  bots: Bots,
  actions: Actions,
  bot: BotAccount,
  onForget: ((userId: string) => Promise<void>) | undefined
): Promise<BotOutcome> {
  const outcome = await actions.settle(bots.remove(bot.userId, 'pointer'))
  if (!outcome.ok) return outcome
  if (actions.issued?.bot.userId === bot.userId) actions.forgetToken()
  await onForget?.(bot.userId)
  return outcome
}
