import { useState, type ReactElement } from 'react'

import {
  Alert,
  Button,
  CircularProgress,
  Typography
} from '@linagora/twake-mui'

import { type ChatApp } from '@/app/createChatApp'
import {
  BOT_QUOTA,
  type BotAccount,
  type BotCredentials
} from '@/domain/botAccount'
import { SettingHelper } from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { IdentityAlert, NoticeAlert, SuspendedNote } from './BotAlerts'
import { CreateBotDialog, DeleteBotDialog, RenameBotDialog } from './BotDialogs'
import { BotTokenPanel } from './BotTokenPanel'
import { useChatApp } from './chatAppContext'
import { useBotActions } from './useBotActions'
import { useBotList } from './useBots'
import { useI18n } from './useI18n'

/**
 * The credentials of the device `SUPERVISION` of a bot just created, or the
 * id alone of a bot that exists (D937).
 */
export interface BotSupervision extends Partial<BotCredentials> {
  userId: string
}

/** What Chat answers once the account of a new bot is set up (D937). */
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
 * Settings › Bots (D937): the bot accounts of the user, one per AI agent.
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
  onSupervise
}: {
  homeserverUrl: string
  onSupervise: Supervise
}): ReactElement | null {
  const { app } = useChatApp()
  return app.bots ? (
    <BotsPanel
      bots={app.bots}
      homeserverUrl={homeserverUrl}
      onSupervise={onSupervise}
    />
  ) : null
}

function BotsPanel({
  bots,
  homeserverUrl,
  onSupervise
}: {
  bots: NonNullable<ChatApp['bots']>
  homeserverUrl: string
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
  dialog,
  actions,
  onSupervise,
  onClose
}: {
  bots: Bots
  dialog: Dialog | null
  actions: Actions
  onSupervise: (next: FailedIdentity) => Promise<void>
  onClose: () => void
}): ReactElement | null {
  const { settle, issued, forgetToken } = actions
  if (!dialog) return null
  if (dialog.kind === 'create') {
    return (
      <CreateBotDialog
        onClose={onClose}
        onCreate={async input => {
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
      onDelete={async () => {
        const outcome = await settle(bots.remove(bot.userId, 'pointer'))
        // Its token panel goes with it
        if (outcome.ok && issued?.bot.userId === bot.userId) forgetToken()
        return outcome
      }}
    />
  )
}

/** The loading, the failure with « Retry », the empty list, or the bots. */
function BotList({
  state,
  isIssuing,
  onIssue,
  onSuspend,
  onRename,
  onDelete
}: {
  state: ReturnType<typeof useBotList>
  isIssuing: boolean
  onIssue: (bot: BotAccount) => void
  onSuspend: (bot: BotAccount) => void
  onRename: (bot: BotAccount) => void
  onDelete: (bot: BotAccount) => void
}): ReactElement {
  const { t } = useI18n()
  if (!state.data?.ok) {
    return state.isPending ? (
      <Alert
        severity="info"
        role="status"
        icon={<CircularProgress size={20} color="inherit" aria-hidden />}
      >
        {t('bots.loading')}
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
    <Stack component="ul" gap={1.5} data-testid="bots-list">
      {state.data.bots.map(bot => (
        <Stack component="li" key={bot.userId} gap={1} data-testid="bot-row">
          <Stack>
            <Typography variant="body2">{bot.name}</Typography>
            <Typography variant="caption" color="text.secondary">
              {bot.userId}
            </Typography>
            <SuspendedNote bot={bot} />
          </Stack>
          <Stack direction="row" gap={1} wrap>
            <Button
              size="small"
              variant="outlined"
              data-testid="bot-issue"
              disabled={isIssuing}
              onClick={() => {
                onIssue(bot)
              }}
            >
              {t('bots.giveToken')}
            </Button>
            <Button
              size="small"
              data-testid="bot-suspend"
              onClick={() => {
                onSuspend(bot)
              }}
            >
              {t('bots.suspend')}
            </Button>
            <Button
              size="small"
              data-testid="bot-rename"
              onClick={() => {
                onRename(bot)
              }}
            >
              {t('bots.rename')}
            </Button>
            <Button
              size="small"
              color="error"
              data-testid="bot-delete"
              onClick={() => {
                onDelete(bot)
              }}
            >
              {t('bots.delete')}
            </Button>
          </Stack>
        </Stack>
      ))}
    </Stack>
  )
}
