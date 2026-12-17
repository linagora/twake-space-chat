import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Checkbox,
  FormControlLabel,
  Radio,
  RadioGroup,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { type ChatApp } from '@/app/createChatApp'
import { type BotAccount } from '@/domain/botAccount'
import { type Room } from '@/domain/room'
import { Stack } from '@/ds/Stack/Stack'

import { BotDialog, useAction } from './BotDialogs'
import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useBotScopes, useOwnChannels } from './useBotScopes'
import { useI18n } from './useI18n'

/**
 * Asks where a bot may go: every room of its owner, or only the channels
 * ticked. Saving writes the choice in the account data of the owner, which
 * Synapse reads to keep the bot out of the other rooms.
 *
 * It opens once the current choice is read, so the form starts on it.
 *
 * Used by: BotsSetting.
 */
export function BotScopeDialog({
  bot,
  bots,
  onClose
}: {
  bot: BotAccount
  bots: NonNullable<ChatApp['bots']>
  onClose: () => void
}): ReactElement | null {
  const scopes = useBotScopes()
  const channels = useOwnChannels()
  if (scopes.isError) {
    return <ScopeShell bot={bot} onClose={onClose} />
  }
  if (!scopes.data) return null
  return (
    <ScopeForm
      bot={bot}
      bots={bots}
      channels={channels}
      initial={scopes.data[bot.userId]?.rooms}
      onClose={onClose}
    />
  )
}

/** The dialog when the current choice could not be read: only its error. */
function ScopeShell({
  bot,
  onClose
}: {
  bot: BotAccount
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <BotDialog
      data-testid="bot-scope-dialog"
      title={t('bots.channelsTitle', { name: bot.name })}
      actionLabel={t('bots.save')}
      isActionDisabled
      isBusy={false}
      error="request_failed"
      onSubmit={onClose}
      onClose={onClose}
    >
      {null}
    </BotDialog>
  )
}

function ScopeForm({
  bot,
  bots,
  channels,
  initial,
  onClose
}: {
  bot: BotAccount
  bots: NonNullable<ChatApp['bots']>
  channels: Room[]
  initial: readonly string[] | undefined
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const action = useAction()
  // `initial` is undefined for a bot with no limit
  const [isOnly, setOnly] = useState(initial !== undefined)
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(initial))
  const [search, setSearch] = useState('')
  const shown = channels.filter(room =>
    room.name.toLowerCase().includes(search.trim().toLowerCase())
  )
  const rooms = isOnly ? [...chosen] : null
  const toggle = (id: string): void => {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    setChosen(next)
    setOnly(true)
  }
  const save = async (): Promise<
    { ok: true } | { ok: false; error: 'request_failed' }
  > => {
    const saved = await bots.saveScope(bot.userId, rooms)
    if (!saved.ok) return { ok: false, error: 'request_failed' }
    await queryClient.invalidateQueries({
      queryKey: chatKeys.botScopes(accountKey)
    })
    app.tracking.trackUiAction({
      name: 'bot_scope_saved',
      rooms: rooms?.length ?? null,
      input: 'pointer'
    })
    return { ok: true }
  }

  return (
    <BotDialog
      data-testid="bot-scope-dialog"
      title={t('bots.channelsTitle', { name: bot.name })}
      actionLabel={t('bots.save')}
      isActionDisabled={false}
      isBusy={action.isBusy}
      error={action.error}
      onSubmit={() => {
        action.run(save, onClose)
      }}
      onClose={onClose}
    >
      <RadioGroup
        value={isOnly ? 'only' : 'all'}
        onChange={event => {
          setOnly(event.target.value === 'only')
        }}
      >
        <FormControlLabel
          value="all"
          control={<Radio />}
          label={t('bots.scopeAll')}
        />
        <FormControlLabel
          value="only"
          control={<Radio />}
          label={t('bots.scopeOnlyThese')}
        />
      </RadioGroup>
      <TextField
        fullWidth
        size="small"
        label={t('bots.searchChannels')}
        value={search}
        onChange={event => {
          setSearch(event.target.value)
        }}
      />
      <Stack component="ul" data-testid="bot-scope-channels">
        {shown.map(room => (
          <li key={room.id}>
            <FormControlLabel
              label={room.name}
              control={
                <Checkbox
                  checked={chosen.has(room.id)}
                  onChange={() => {
                    toggle(room.id)
                  }}
                />
              }
            />
          </li>
        ))}
      </Stack>
      <Typography variant="body2" color="text.secondary" role="status">
        {!isOnly
          ? t('bots.summaryAll')
          : chosen.size === 0
            ? t('bots.summaryNone')
            : t('bots.summaryCount', { smart_count: chosen.size })}
      </Typography>
    </BotDialog>
  )
}
