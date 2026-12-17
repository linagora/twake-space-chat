import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Alert,
  Checkbox,
  FormControlLabel,
  Radio,
  RadioGroup,
  TextField,
  Tooltip,
  Typography
} from '@linagora/twake-mui'

import { type ChatApp } from '@/app/createChatApp'
import { type BotAccount, type BotOutcome } from '@/domain/botAccount'
import { type Room } from '@/domain/room'
import { Stack } from '@/ds/Stack/Stack'

import { BotDialog, useAction } from './BotDialogs'
import { useChatApp } from './chatAppContext'
import { saveBotScope } from './saveBotScope'
import { useBotScopes, useInviteRights, useOwnChannels } from './useBotScopes'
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
  const rights = useInviteRights(channels)
  if (scopes.isError) {
    return <ScopeShell bot={bot} onClose={onClose} />
  }
  if (!scopes.data || !rights) return null
  return (
    <ScopeForm
      bot={bot}
      bots={bots}
      channels={channels}
      rights={rights}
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
  rights,
  initial,
  onClose
}: {
  bot: BotAccount
  bots: NonNullable<ChatApp['bots']>
  channels: Room[]
  rights: ReadonlyMap<string, boolean>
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
  const [notInvited, setNotInvited] = useState<string[]>([])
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
  const save = (): Promise<BotOutcome<{ notInvited: string[] }>> =>
    saveBotScope({
      app,
      bots,
      queryClient,
      accountKey,
      bot,
      rooms,
      // a room kept in the scope that the owner cannot invite to is not retried
      toInvite: channels.filter(
        room => chosen.has(room.id) && rights.get(room.id) === true
      )
    })

  return (
    <BotDialog
      data-testid="bot-scope-dialog"
      title={t('bots.channelsTitle', { name: bot.name })}
      actionLabel={t('bots.save')}
      isActionDisabled={false}
      isBusy={action.isBusy}
      error={action.error}
      onSubmit={() => {
        action.run(save, ({ notInvited: names }) => {
          if (names.length === 0) onClose()
          else setNotInvited(names)
        })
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
          control={<Radio data-testid="bot-scope-all" />}
          label={t('bots.scopeAll')}
        />
        <FormControlLabel
          value="only"
          control={<Radio data-testid="bot-scope-only" />}
          label={t('bots.scopeOnlyThese')}
        />
      </RadioGroup>
      <TextField
        fullWidth
        size="small"
        placeholder={t('bots.searchChannels')}
        slotProps={{
          htmlInput: {
            'aria-label': t('bots.searchChannels'),
            'data-testid': 'bot-scope-search'
          }
        }}
        value={search}
        onChange={event => {
          setSearch(event.target.value)
        }}
      />
      <Stack component="ul" data-testid="bot-scope-channels">
        {shown.map(room => (
          <ChannelRow
            key={room.id}
            room={room}
            isChecked={chosen.has(room.id)}
            isLocked={
              rights.get(room.id) !== true && !initial?.includes(room.id)
            }
            onToggle={() => {
              toggle(room.id)
            }}
          />
        ))}
      </Stack>
      <Typography variant="body2" color="text.secondary" role="status">
        {summary(t, isOnly, chosen.size)}
      </Typography>
      {notInvited.length > 0 ? (
        <Alert severity="warning" role="alert">
          {t('bots.notInvited', { rooms: notInvited.join(', ') })}
        </Alert>
      ) : null}
    </BotDialog>
  )
}

function summary(
  t: ReturnType<typeof useI18n>['t'],
  isOnly: boolean,
  count: number
): string {
  if (!isOnly) return t('bots.summaryAll')
  return count === 0
    ? t('bots.summaryNone')
    : t('bots.summaryCount', { smart_count: count })
}

/**
 * One channel of the list. A channel where the owner cannot invite is
 * disabled, with the reason in a tooltip.
 */
function ChannelRow({
  room,
  isChecked,
  isLocked,
  onToggle
}: {
  room: Room
  isChecked: boolean
  isLocked: boolean
  onToggle: () => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <li>
      <Tooltip title={isLocked ? t('bots.cannotInvite') : ''} placement="right">
        {/* a disabled control fires no event: the span carries the tooltip */}
        <span>
          <FormControlLabel
            label={room.name}
            disabled={isLocked}
            control={
              <Checkbox
                data-testid="bot-scope-channel"
                checked={isChecked}
                onChange={onToggle}
              />
            }
          />
        </span>
      </Tooltip>
    </li>
  )
}
