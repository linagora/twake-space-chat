import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

import { HeroPhoto, PhotoButton } from '@/ds/HeroPhoto/HeroPhoto'
import { BotBadge } from '@/ds/MessageBubble/MessageParts'
import { HeroName, PanelHero } from '@/ds/PanelHero/PanelHero'
import { Stack } from '@/ds/Stack/Stack'
import { HERO_AVATAR_SIZE } from '@/ds/heroAvatar'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'
import { useIsMyAssistant, useMyBot } from './useMyBot'
import { useBusyText, usePresenceText, useStatus } from './useStatus'

export function PersonHero({
  userId,
  name,
  avatarUrl,
  isBot,
  component,
  isInDetailHero = false,
  note
}: {
  userId: string | null
  name: string
  avatarUrl: string | null
  isBot: boolean
  component: 'h2' | 'h3'
  isInDetailHero?: boolean
  note?: string
}): ReactElement {
  const { t } = useI18n()
  const [isPhotoLarge, setIsPhotoLarge] = useState(false)
  const [hasBeenLarge, setHasBeenLarge] = useState(false)
  const largePhoto = useMediaUrl(isPhotoLarge ? avatarUrl : null, 640)

  if (isPhotoLarge && largePhoto) {
    return (
      <Stack paddingY={isInDetailHero ? 0 : 3}>
        <HeroPhoto
          src={largePhoto}
          label={t('info.photoSmall')}
          onClick={() => {
            setIsPhotoLarge(false)
            setHasBeenLarge(true)
          }}
        >
          <HeroName name={name} component={component} color="inherit" />
        </HeroPhoto>
      </Stack>
    )
  }
  return (
    <PanelHero
      paddingY={isInDetailHero ? 0 : 2}
      avatar={
        <HeroAvatar
          userId={userId}
          name={name}
          avatarUrl={avatarUrl}
          takesFocus={hasBeenLarge}
          onEnlarge={() => {
            setIsPhotoLarge(true)
          }}
        />
      }
    >
      <HeroName name={name} component={component}>
        <PersonBadges userId={userId} isBot={isBot} />
      </HeroName>
      {note ? (
        <Typography
          variant="body2"
          color="text.secondary"
          data-testid="profile-bot-note"
        >
          {note}
        </Typography>
      ) : null}
      <StatusLines userId={userId} />
    </PanelHero>
  )
}

function HeroAvatar({
  userId,
  name,
  avatarUrl,
  takesFocus,
  onEnlarge
}: {
  userId: string | null
  name: string
  avatarUrl: string | null
  takesFocus: boolean
  onEnlarge: () => void
}): ReactElement {
  const { t } = useI18n()
  const isAssistant = useIsMyAssistant().isUser(userId)
  return avatarUrl && !isAssistant ? (
    <PhotoButton
      label={t('info.photoLarge')}
      takesFocus={takesFocus}
      onClick={onEnlarge}
    >
      <PersonAvatar
        name={name}
        mxcUrl={avatarUrl}
        size={HERO_AVATAR_SIZE}
        inButton
        presenceOf={userId}
      />
    </PhotoButton>
  ) : (
    <PersonAvatar
      name={name}
      mxcUrl={avatarUrl}
      size={HERO_AVATAR_SIZE}
      isAssistant={isAssistant}
      presenceOf={userId}
    />
  )
}

function useIsVerifiedAssistant(userId: string | null): boolean {
  const { app, accountKey } = useChatApp()
  const myBot = useMyBot()
  const isAssistant = myBot?.userId === userId
  const botId = userId ?? ''
  const deviceId = isAssistant ? myBot.deviceId : ''
  const { data: isVerified = false } = useQuery({
    queryKey: chatKeys.deviceVerified(accountKey, botId, deviceId),
    queryFn: () => app.encryption.fetchDeviceVerified(botId, deviceId),
    enabled: isAssistant
  })
  return isAssistant && isVerified
}

function useIsShownAsBot(userId: string | null, isBot: boolean): boolean {
  const { app } = useChatApp()
  return isBot || userId === app.rooms.channelSuggestions?.userId
}

export type BotKind = 'person' | 'myAssistant' | 'bot'

export function useBotKind(userId: string, isBot: boolean): BotKind {
  const isShownAsBot = useIsShownAsBot(userId, isBot)
  const isMyAssistant = useIsMyAssistant().isUser(userId)
  if (!isShownAsBot) return 'person'
  return isMyAssistant ? 'myAssistant' : 'bot'
}

function PersonBadges({
  userId,
  isBot
}: {
  userId: string | null
  isBot: boolean
}): ReactElement {
  const { t } = useI18n()
  const isVerifiedAssistant = useIsVerifiedAssistant(userId)
  const isShownAsBot = useIsShownAsBot(userId, isBot)
  return (
    <>
      {isShownAsBot ? <BotBadge label={t('profile.bot')} /> : null}
      {isVerifiedAssistant ? (
        <span data-testid="verified-by-twake">
          <BotBadge label={t('assistant.verifiedByTwake')} />
        </span>
      ) : null}
    </>
  )
}

function StatusLines({ userId }: { userId: string | null }): ReactElement {
  const status = useStatus(userId, true)
  const busy = useBusyText(userId)
  const presenceText = usePresenceText(userId, true)
  return (
    <>
      {status ? (
        <Typography variant="body2" data-testid="profile-status">
          {status}
        </Typography>
      ) : null}
      {busy ? (
        <Typography variant="body2" data-testid="profile-busy">
          {busy}
        </Typography>
      ) : null}
      {presenceText ? (
        <Typography
          variant="body2"
          color="text.secondary"
          data-testid="profile-presence"
        >
          {presenceText}
        </Typography>
      ) : null}
    </>
  )
}
