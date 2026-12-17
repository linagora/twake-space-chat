import { type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Button, Typography } from '@linagora/twake-mui'

import { type BotAccount } from '@/domain/botAccount'
import { IconAction } from '@/ds/IconAction/IconAction'
import { OutlinedCard } from '@/ds/OutlinedCard/OutlinedCard'
import { Stack } from '@/ds/Stack/Stack'
import { MoreVert } from '@/ds/icons'

import { SuspendedNote } from './BotAlerts'
import { useI18n } from './useI18n'

/**
 * One bot of the list: name, id, where it may go, and its two main buttons
 * « Connect an agent » and « Channels », then the « … » button of the menu.
 *
 * Used by: BotList.
 */
export function BotRow({
  bot,
  scopeLine,
  isIssuing,
  isShowingToken,
  onConnect,
  onChannels,
  onMore
}: {
  bot: BotAccount
  scopeLine: string
  isIssuing: boolean
  isShowingToken: boolean
  onConnect: () => void
  onChannels: () => void
  onMore: (anchor: HTMLElement) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <OutlinedCard component="li" data-testid="bot-row">
      <Stack>
        <Typography variant="body2">{bot.name}</Typography>
        <Typography variant="caption" color="text.secondary">
          {bot.userId}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {scopeLine}
        </Typography>
        <SuspendedNote bot={bot} />
      </Stack>
      <Stack direction="row" gap={1} wrap align="center">
        {isShowingToken ? null : (
          <Button
            size="small"
            variant="outlined"
            data-testid="bot-issue"
            disabled={isIssuing}
            onClick={onConnect}
          >
            {t('bots.connect')}
          </Button>
        )}
        <Button size="small" data-testid="bot-channels" onClick={onChannels}>
          {t('bots.channels')}
        </Button>
        <IconAction
          label={t('bots.moreActions', { name: bot.name })}
          data-testid="bot-more"
          onClick={event => {
            onMore(event.currentTarget)
          }}
        >
          <Icon icon={MoreVert} />
        </IconAction>
      </Stack>
    </OutlinedCard>
  )
}
