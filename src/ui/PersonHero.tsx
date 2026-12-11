// The head of the card of a person, the same in the profile of an author and
// in the Contact info of a direct message (Clément, 2026-11-09).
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

/**
 * The avatar of a person with its presence dot, the name with the bot and
 * « verified by Twake » badges, then the status they wrote and their
 * presence, on two lines (D54, D466).
 *
 * How it works: the status and the presence are read once per person shown
 * (useStatus, usePresenceText: one TanStack query each, kept live while
 * shown, D474); the dot of the avatar reads the same presence query. A press
 * on the picture shows it across the pane (local state `isPhotoLarge`); the
 * picture takes the focus, Escape or a press shrinks it and the avatar takes
 * the focus back. The badges are said beside the name, not in its heading.
 * The assistant of the user keeps its icon and has no picture to enlarge.
 *
 * Used by: ProfilePanel, InfoPanel (direct message).
 */
export function PersonHero({
  userId,
  name,
  avatarUrl,
  isBot,
  component,
  isInDetailHero = false,
  note
}: {
  /** Null while the other person of a direct room is not known yet. */
  userId: string | null
  name: string
  avatarUrl: string | null
  /** The member is a bot (its commands, D27). */
  isBot: boolean
  /** The heading level of the name, by the place of the card. */
  component: 'h2' | 'h3'
  /** In the grey head of a detail page, which gives the space around it. */
  isInDetailHero?: boolean
  /** A line under the name, before the status (the note of a bot). */
  note?: string
}): ReactElement {
  const { t } = useI18n()
  const [isPhotoLarge, setIsPhotoLarge] = useState(false)
  // Once the large picture closed, the avatar shown again takes the focus
  const [hasBeenLarge, setHasBeenLarge] = useState(false)
  const largePhoto = useMediaUrl(isPhotoLarge ? avatarUrl : null, 640)

  if (isPhotoLarge && largePhoto) {
    return (
      // HeroPhoto climbs 24 px up to the header: give them back, unless the
      // head of the detail page already does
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

/** The avatar with its presence dot; a picture is a button that enlarges it. */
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
  // The assistant of the user keeps its icon: no picture to enlarge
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

/**
 * Whether a person is the assistant of the user AND the encryption of this
 * device verified the device the harness attests for it (D212, issue
 * #1448): never on the user id alone. A TanStack query under the
 * `user-trust` keys, read again at each sync; false while it loads or when
 * it fails.
 */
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

/**
 * Whether a person is drawn as a bot: a member the commands mark as one
 * (D27), or the listener of the suggestions, though no command says so (D74).
 *
 * Used by: PersonBadges (the « Bot » badge), useBotKind.
 */
function useIsShownAsBot(userId: string | null, isBot: boolean): boolean {
  const { app } = useChatApp()
  return isBot || userId === app.rooms.channelSuggestions?.userId
}

/** A person, the user's own assistant (whom they write to), or another bot. */
export type BotKind = 'person' | 'myAssistant' | 'bot'

/**
 * What a person is for the actions of a profile: a bot takes no call, and
 * only the user's own assistant takes their messages (Clément, 2026-11-25).
 *
 * How it works: the bot test of the « Bot » badge, then the assistant ToM
 * gives (useIsMyAssistant, a TanStack query): `bot` until that is read.
 *
 * Used by: ProfilePanel (its note and its tiles).
 */
export function useBotKind(userId: string, isBot: boolean): BotKind {
  const isShownAsBot = useIsShownAsBot(userId, isBot)
  const isMyAssistant = useIsMyAssistant().isUser(userId)
  if (!isShownAsBot) return 'person'
  return isMyAssistant ? 'myAssistant' : 'bot'
}

/** After the name: « Bot », and « Verified by Twake » for the assistant. */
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

/**
 * The status the person wrote, then their presence, each on its line. The
 * hero is the person in focus (profile pane, « Contact info »): watched as a
 * priority (#1297).
 */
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
