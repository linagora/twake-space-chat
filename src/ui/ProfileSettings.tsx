import { useState, type ReactElement } from 'react'

import { Check, Copy, Icon } from '@linagora/twake-icons'
import { Button, Link, Typography } from '@linagora/twake-mui'

import { HeroPhoto, PhotoButton } from '@/ds/HeroPhoto/HeroPhoto'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { HeroName } from '@/ds/PanelHero/PanelHero'
import { ProfileCard, ProfileRow } from '@/ds/ProfileCard/ProfileCard'
import { Stack } from '@/ds/Stack/Stack'

import { useOwnProfile } from './AppFrame'
import { ContactsVisibilitySetting } from './ContactsVisibilitySetting'
import { EditOwnProfileDialog } from './EditOwnProfileDialog'
import { InviteDialog } from './InviteDialog'
import { PersonAvatar } from './PersonAvatar'
import { StatusDialog } from './StatusDialog'
import { useChatApp } from './chatAppContext'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'
import { useOwnProfileEdit } from './useOwnProfileEdit'
import { useStatus } from './useStatus'

/**
 * The profile of the user, as the Flutter client shows it: picture, name and
 * Matrix id. Chat never edits it (D18): the common settings of Twake do,
 * and delete the account, when the well-known names their page.
 */
export function ProfileSettings(): ReactElement {
  const { t } = useI18n()
  const { app, userId } = useChatApp()
  const profile = useOwnProfile()
  // Refused clipboard (no https, no permission): the id is there to copy
  const { isCopied, isRefused, copy } = useCopy()
  const url = app.settings.commonSettingsUrl
  const [isStatusOpen, setIsStatusOpen] = useState(false)
  const [isInviteOpen, setIsInviteOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isPhotoLarge, setIsPhotoLarge] = useState(false)
  const largePhoto = useMediaUrl(isPhotoLarge ? profile.mxcUrl : null, 640)
  // Chat edits the name and the picture where the server allows (D239)
  const editable = useOwnProfileEdit()

  const copyId = async (): Promise<void> => {
    if (await copy(userId)) {
      app.tracking.trackUiAction({ name: 'user_id_copied', input: 'pointer' })
    }
  }
  const openCommonSettings = (): void => {
    app.tracking.trackUiAction({
      name: 'common_settings_opened',
      input: 'pointer'
    })
  }

  const status = useStatus(userId)

  return (
    <Stack gap={3} data-testid="profile-settings">
      {isPhotoLarge && largePhoto ? (
        <Stack paddingY={3}>
          <HeroPhoto
            src={largePhoto}
            label={t('info.photoSmall')}
            onClick={() => {
              setIsPhotoLarge(false)
            }}
          >
            <HeroName name={profile.name} component="p" color="inherit" />
          </HeroPhoto>
        </Stack>
      ) : null}
      {/* Wraps: on a phone the button goes under the id, not over it */}
      <Stack
        direction="row"
        wrap
        gap={2}
        align="center"
        justify="space-between"
      >
        <Stack direction="row" gap={2} align="center">
          {profile.mxcUrl ? (
            <PhotoButton
              label={t('info.photoLarge')}
              onClick={() => {
                setIsPhotoLarge(true)
              }}
            >
              <PersonAvatar
                name={profile.name}
                mxcUrl={profile.mxcUrl}
                size={72}
                inButton
              />
            </PhotoButton>
          ) : (
            <PersonAvatar name={profile.name} mxcUrl={null} size={72} />
          )}
          <Stack>
            <Typography variant="h6" component="h2" data-testid="profile-name">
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
                color="primary"
                label={
                  isCopied ? t('info.copied') : t('profileSettings.copyId')
                }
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
        {url ? (
          <Button
            component="a"
            variant="outlined"
            href={url}
            target="_blank"
            rel="noreferrer noopener"
            data-testid="profile-edit"
            onClick={openCommonSettings}
          >
            {t('profileSettings.edit')}
          </Button>
        ) : null}
      </Stack>
      <LiveStatus text={isCopied ? t('info.copied') : ''} />
      {isRefused ? (
        <Typography role="alert" variant="body2">
          {t('profileSettings.copyRefused')}
        </Typography>
      ) : null}
      <ProfileCard>
        {/* Also in the account menu, which a Twake platform bar replaces (D64) */}
        {app.profile.setStatus ? (
          <ProfileRow
            label={t('status.set')}
            value={status}
            data-testid="profile-set-status"
            onClick={() => {
              setIsStatusOpen(true)
            }}
          />
        ) : null}
        <ProfileRow
          label={t('contacts.inviteFriend')}
          data-testid="profile-invite"
          onClick={() => {
            setIsInviteOpen(true)
          }}
        />
        {editable ? (
          <ProfileRow
            label={t('info.edit')}
            data-testid="profile-edit-own"
            onClick={() => {
              setIsEditing(true)
            }}
          />
        ) : null}
      </ProfileCard>
      {isInviteOpen ? (
        <InviteDialog
          onClose={() => {
            setIsInviteOpen(false)
          }}
        />
      ) : null}
      {isStatusOpen ? (
        <StatusDialog
          onClose={() => {
            setIsStatusOpen(false)
          }}
        />
      ) : null}
      <ContactsVisibilitySetting />
      {isEditing && editable ? (
        <EditOwnProfileDialog
          editable={editable}
          onClose={() => {
            setIsEditing(false)
          }}
        />
      ) : null}
      {url ? (
        <Stack gap={1} align="start">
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
      ) : editable ? null : (
        <Typography variant="body2" color="text.secondary">
          {t('profileSettings.readOnly')}
        </Typography>
      )}
    </Stack>
  )
}
