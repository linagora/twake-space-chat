import { useState, type ReactElement } from 'react'

import { Check, Copy, Icon } from '@linagora/twake-icons'
import { Link, Typography } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { Stack } from '@/ds/Stack/Stack'

import { useOwnProfile } from './AppFrame'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/**
 * The profile of the user, as the Flutter client shows it: picture, name and
 * Matrix id. Chat never edits it (D18): the common settings of Twake do,
 * and delete the account, when the well-known names their page.
 */
export function ProfileSettings(): ReactElement {
  const { t } = useI18n()
  const { app, userId } = useChatApp()
  const profile = useOwnProfile()
  const [isCopied, setIsCopied] = useState(false)
  const [isRefused, setIsRefused] = useState(false)
  const url = app.commonSettingsUrl

  const copyId = async (): Promise<void> => {
    app.trackUiAction({ name: 'user_id_copied', input: 'pointer' })
    try {
      await navigator.clipboard.writeText(userId)
    } catch {
      // Refused clipboard (no https, no permission): the id is there to copy
      setIsRefused(true)
      return
    }
    setIsCopied(true)
    setTimeout(() => {
      setIsCopied(false)
    }, 2000)
  }
  const openCommonSettings = (): void => {
    app.trackUiAction({ name: 'common_settings_opened', input: 'pointer' })
  }

  return (
    <Stack gap={2} data-testid="profile-settings">
      <Stack direction="row" gap={2} align="center">
        <PersonAvatar name={profile.name} mxcUrl={profile.mxcUrl} size={72} />
        <Stack>
          <Typography variant="h6" component="h2">
            {profile.name}
          </Typography>
          <Stack direction="row" gap={1} align="center">
            <Typography
              variant="body2"
              color="text.secondary"
              data-testid="profile-id"
            >
              {userId}
            </Typography>
            <IconAction
              size="small"
              label={isCopied ? t('info.copied') : t('profileSettings.copyId')}
              data-testid="profile-id-copy"
              onClick={() => {
                void copyId()
              }}
            >
              <Icon icon={isCopied ? Check : Copy} />
            </IconAction>
          </Stack>
        </Stack>
      </Stack>
      <LiveStatus text={isCopied ? t('info.copied') : ''} />
      {isRefused ? (
        <Typography role="alert" variant="body2">
          {t('profileSettings.copyRefused')}
        </Typography>
      ) : null}
      {url ? (
        <Stack gap={1} align="start">
          <Link
            href={url}
            target="_blank"
            rel="noreferrer noopener"
            data-testid="profile-edit"
            onClick={openCommonSettings}
          >
            {t('profileSettings.edit')}
          </Link>
          <Link
            color="error"
            href={url}
            target="_blank"
            rel="noreferrer noopener"
            data-testid="account-delete"
            onClick={openCommonSettings}
          >
            {t('profileSettings.delete')}
          </Link>
        </Stack>
      ) : (
        <Typography variant="body2" color="text.secondary">
          {t('profileSettings.readOnly')}
        </Typography>
      )}
    </Stack>
  )
}
