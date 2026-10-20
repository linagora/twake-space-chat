import { HttpAnalytics } from '@/adapters/analytics/HttpAnalytics'
import { TwakeScribe } from '@/adapters/assistant/TwakeScribe'
import { BrowserNotifier } from '@/adapters/browser/BrowserNotifier'
import { BrowserPushSubscriber } from '@/adapters/browser/BrowserPushSubscriber'
import { StorageRoomListCache } from '@/adapters/browser/StorageRoomListCache'
import { pausedWhileHidden } from '@/adapters/browser/pausedWhileHidden'
import { TwakeDrivePicker } from '@/adapters/drive/TwakeDrivePicker'
import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { lazyCallMedia } from '@/adapters/livekit/lazyCallMedia'
import { TwakeMailComposer } from '@/adapters/mail/TwakeMailComposer'
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { MeetActions } from '@/adapters/meet/MeetActions'
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { TwakeProxyGifs } from '@/adapters/proxy/TwakeProxyGifs'
import { TomAssistantSuggestions } from '@/adapters/tom/TomAssistantSuggestions'
import { TomBotProvisioning } from '@/adapters/tom/TomBotProvisioning'
import { TomContactsVisibility } from '@/adapters/tom/TomContactsVisibility'
import { TomDirectory } from '@/adapters/tom/TomDirectory'
import { TomRecoveryVault } from '@/adapters/tom/TomRecoveryVault'
import { TomUserSettings } from '@/adapters/tom/TomUserSettings'
import { TomVisitorReactions } from '@/adapters/tom/TomVisitorReactions'
import {
  commonSettingsUrlFor,
  type TwakeServices
} from '@/domain/twakeServices'

import { SpaceNotifier } from './SpaceNotifier'
import { APP_VERSION, type AppConfig } from './config'
import { createChatApp, type ChatApp } from './createChatApp'
import { type MatrixServices } from './matrixSession'

/**
 * The composition root of a session: the adapters of the Matrix client, of
 * ToM and of the Twake services, given to the use cases. `stop` signs out.
 */
export function wireChatApp(
  config: AppConfig,
  credentials: MatrixCredentials,
  matrix: MatrixServices,
  services: TwakeServices,
  /** The stack of the workplace (Drive, scribe, Mail); null without it. */
  workplace: WorkplaceStack | null
): { app: ChatApp; stop: () => Promise<void> } {
  const getAuthorizationHeader = (): string =>
    `Bearer ${credentials.accessToken}`
  const tomUrl = services.tomServerUrl
  // The events go to ToM, which publishes them (D26); ANALYTICS_URL overrides
  const analyticsUrl =
    config.analyticsUrl ?? (tomUrl ? `${tomUrl}/_twake/v1/analytics` : null)
  const pushSubscriber = new BrowserPushSubscriber()
  const app = createChatApp({
    chatRepository: matrix.chatRepository,
    timelines: matrix.timelines,
    messageSender: matrix.messageSender,
    notificationRules: matrix.notificationRules,
    accountPrefs: matrix.accountPrefs,
    roomList: matrix.roomList,
    roomManagement: matrix.roomManagement,
    encryption: matrix.encryption,
    verification: matrix.verification,
    // Nothing leaves the browser without an analytics endpoint (§12)
    analytics: analyticsUrl
      ? new HttpAnalytics({
          url: analyticsUrl,
          app: 'twake-chat',
          version: APP_VERSION,
          getAccessToken: () => credentials.accessToken
        })
      : new InMemoryAnalytics(),
    directory: tomUrl
      ? new TomDirectory(tomUrl, getAuthorizationHeader)
      : undefined,
    botProvisioning: tomUrl
      ? new TomBotProvisioning(tomUrl, getAuthorizationHeader)
      : undefined,
    suggestionsUserId: services.suggestionsUserId,
    assistantSuggestions: tomUrl
      ? new TomAssistantSuggestions(tomUrl, getAuthorizationHeader)
      : undefined,
    // An OpenID token, never the access token: the proxy is another service
    gifs: config.twakeProxyUrl
      ? new TwakeProxyGifs(config.twakeProxyUrl, () =>
          matrix.session.getOpenIdToken()
        )
      : undefined,
    recoveryVault: tomUrl
      ? new TomRecoveryVault(tomUrl, getAuthorizationHeader)
      : undefined,
    // The theme of the common settings, shared by the Twake apps (D38)
    userSettings:
      tomUrl && services.commonSettings
        ? new TomUserSettings(
            tomUrl,
            credentials.userId,
            getAuthorizationHeader
          )
        : undefined,
    contactsVisibility: tomUrl
      ? new TomContactsVisibility(
          tomUrl,
          credentials.userId,
          getAuthorizationHeader
        )
      : undefined,
    // The visitors of the public pages react without an account (D122)
    visitorReactions: config.publicPagesUrl
      ? new TomVisitorReactions(config.publicPagesUrl)
      : undefined,
    commonSettingsUrl: services.commonSettings
      ? commonSettingsUrlFor(services.commonSettings, credentials.userId)
      : null,
    roomListCache: new StorageRoomListCache(localStorage, credentials.userId),
    notifier: new SpaceNotifier(new BrowserNotifier(localStorage)),
    searchIndex: matrix.searchIndex,
    // The one choice covers the analytics and the error reports (D40)
    consentStore:
      analyticsUrl || config.sentry ? matrix.consentStore : undefined,
    consentScope: analyticsUrl
      ? config.sentry
        ? 'both'
        : 'analytics'
      : 'errors',
    webPush: config.webPush
      ? {
          config: config.webPush,
          subscriber: pushSubscriber,
          pusher: matrix.pushPusher
        }
      : undefined,
    assistantQuestions: matrix.assistantQuestions,
    calls: matrix.calls,
    callMedia: lazyCallMedia(),
    // What Meet does in a call beyond the media (D30), when it is there
    meetingActions: services.meet
      ? new MeetActions(services.meet.baseUrl)
      : undefined,
    meetFeatures: services.meet?.features ?? null,
    meetUrl: services.meet?.baseUrl ?? null,
    supportContact: services.supportContact,
    bansEnabled: services.bansEnabled,
    presence: pausedWhileHidden(matrix.presence),
    polls: matrix.polls,
    ownProfile: matrix.ownProfile,
    drivePicker: workplace ? new TwakeDrivePicker(workplace) : undefined,
    // The stack of the workplace that serves Drive serves the assistant too
    scribe: workplace ? new TwakeScribe(workplace) : undefined,
    // and sends the intent of the composer to Twake Mail (D65)
    mailComposer: workplace ? new TwakeMailComposer(workplace) : undefined
  })
  const stop = async (): Promise<void> => {
    app.settings.analyticsConsent?.end()
    await app.calls.callControls?.leave('pointer')
    // This browser stops receiving: Synapse drops the pusher with the device
    await pushSubscriber.unsubscribe().catch(() => undefined)
    await matrix.session.signOut()
  }
  return { app, stop }
}
