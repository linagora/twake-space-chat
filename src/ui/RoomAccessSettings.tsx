import { type ReactElement } from 'react'

import {
  FormControlLabel,
  Radio,
  RadioGroup,
  Typography
} from '@linagora/twake-mui'

import { type JoinRuleChoice, type RoomAccess } from '@/domain/roomManagement'
import { GroupLabel } from '@/ds/GroupLabel/GroupLabel'
import { PanelSurface } from '@/ds/PanelCard/PanelCard'
import { Stack } from '@/ds/Stack/Stack'
import { ToggleRow } from '@/ds/ToggleRow/ToggleRow'

import { useI18n } from './useI18n'

/**
 * « Who can join » and « In directory » in the Edit view of a group, channel
 * or space (D516): invitation only, on request or public, and whether the room
 * directory lists it. An encrypted room is never offered « Public » nor the
 * listing (D187), unless it already has them, to take them away. A rule that
 * is none of the three (`restricted` to a space) is told, never replaced. While
 * the public web page is on the room stays public and listed (D388).
 */
export function RoomAccessSettings({
  access,
  joinRule,
  isListed,
  canList = true,
  isEncrypted,
  hasPublicPage,
  onJoinRule,
  onListed
}: {
  access: RoomAccess
  joinRule: JoinRuleChoice | 'other'
  isListed: boolean
  /** False when the user or the server cannot list the room. */
  canList?: boolean
  isEncrypted: boolean
  hasPublicPage: boolean
  onJoinRule: (rule: JoinRuleChoice) => void
  onListed: (listed: boolean) => void
}): ReactElement {
  const { t } = useI18n()
  const rules: JoinRuleChoice[] = ['invite', 'knock', 'public']
  const offered = rules.filter(
    rule => rule !== 'public' || !isEncrypted || access.joinRule === 'public'
  )
  const showsListing = canList && (!isEncrypted || access.isListed)

  return (
    <div data-testid="edit-room-access">
      <GroupLabel>{t('info.access.title')}</GroupLabel>
      <PanelSurface>
        <Stack paddingY={1.75} gap={1}>
          {joinRule === 'other' ? (
            <Typography variant="body2" color="text.secondary">
              {t('info.access.other')}
            </Typography>
          ) : (
            <RadioGroup
              aria-label={t('info.access.title')}
              value={joinRule}
              onChange={(_event, next) => {
                onJoinRule(next as JoinRuleChoice)
              }}
            >
              {offered.map(rule => (
                <FormControlLabel
                  key={rule}
                  value={rule}
                  disabled={hasPublicPage && rule !== 'public'}
                  control={
                    <Radio
                      slotProps={{
                        input: {
                          'data-testid': `edit-room-access-${rule}`
                        } as object
                      }}
                    />
                  }
                  label={t(`info.access.${rule}`)}
                />
              ))}
            </RadioGroup>
          )}
          <Typography variant="body2" color="text.secondary">
            {hasPublicPage
              ? t('info.access.pageOn')
              : isEncrypted
                ? t('info.access.encrypted')
                : t('info.access.help')}
          </Typography>
        </Stack>
        {showsListing ? (
          <Stack paddingY={1.75}>
            <ToggleRow
              label={t('info.access.listed')}
              help={t('info.access.listedHelp')}
              checked={isListed || hasPublicPage}
              disabled={hasPublicPage}
              data-testid="edit-room-listed"
              onChange={onListed}
            />
          </Stack>
        ) : null}
      </PanelSurface>
    </div>
  )
}
