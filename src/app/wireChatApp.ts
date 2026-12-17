import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { HttpAnalytics } from '@/adapters/analytics/HttpAnalytics'
import { TwakeAssistantPanel } from '@/adapters/assistant/TwakeAssistantPanel'
import { TwakeScribe } from '@/adapters/assistant/TwakeScribe'
import { BrowserNotifier } from '@/adapters/browser/BrowserNotifier'
import { BrowserPushSubscriber } from '@/adapters/browser/BrowserPushSubscriber'
import { StorageContactNamesCache } from '@/adapters/browser/StorageContactNamesCache'
import { clearRoomListCache } from '@/adapters/browser/StorageRoomListCache'
import { pausedWhileHidden } from '@/adapters/browser/pausedWhileHidden'
import { TwakeCalendarAvailability } from '@/adapters/calendar/TwakeCalendarAvailability'
import { TwakeCalendarScheduler } from '@/adapters/calendar/TwakeCalendarScheduler'
import { TwakeDriveFiles } from '@/adapters/drive/TwakeDriveFiles'
import { TwakeDrivePicker } from '@/adapters/drive/TwakeDrivePicker'
import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { stackFetch } from '@/adapters/drive/stackFetch'
import { lazyCallMedia } from '@/adapters/livekit/lazyCallMedia'
import { TwakeMailComposer } from '@/adapters/mail/TwakeMailComposer'
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { MeetActions } from '@/adapters/meet/MeetActions'
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type TwakeOidcSession } from '@/adapters/oidc/TwakeOidcSession'
import { TwakeProxyGifs } from '@/adapters/proxy/TwakeProxyGifs'
import { SideServiceAssistantSuggestions } from '@/adapters/sideService/SideServiceAssistantSuggestions'
import { SideServiceBotProvisioning } from '@/adapters/sideService/SideServiceBotProvisioning'
import { lazyBotAccounts } from '@/adapters/sideService/lazyBotAccounts'
import { TwakeTaskCreator } from '@/adapters/tasks/TwakeTaskCreator'
import { TwakeTasks } from '@/adapters/tasks/TwakeTasks'
import { RemoteTomPeople } from '@/adapters/tom/RemoteTomPeople'
import { TomContactsVisibility } from '@/adapters/tom/TomContactsVisibility'
import { TomDirectory } from '@/adapters/tom/TomDirectory'
import { TomRecoveryVault } from '@/adapters/tom/TomRecoveryVault'
import { TomUserSettings } from '@/adapters/tom/TomUserSettings'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type DriveShareReader } from '@/application/ports/DriveShareReader'
import {
  commonSettingsUrlFor,
  type TwakeServices
} from '@/domain/twakeServices'

import { SpaceNotifier } from './SpaceNotifier'
import { botAuthorization } from './botAuthorization'
import { APP_VERSION, type AppConfig } from './config'
import { createChatApp, type ChatApp } from './createChatApp'
import { type MatrixServices } from './matrixSession'
import { pickCallFrame } from './pickCallFrame'
import { twakeSsoOf } from './twakeSso'

/**
 * The reader of Drive shares, loaded at the first card to read: it is no part
 * of the first page (budget of the initial JavaScript).
 */
const lazyDriveShareReader: DriveShareReader = {
  readShare: async ref => {
    const { TwakeDriveShareReader } =
      await import('@/adapters/drive/TwakeDriveShareReader')
    return new TwakeDriveShareReader().readShare(ref)
  }
}

export interface WireOptions {
  /** The stack of the workplace (Drive, scribe, Mail); null without it. */
  workplace: WorkplaceStack | null
  /** The Twake SSO of this account, whose token Tasks takes; null without it. */
  sso?: Pick<
    TwakeOidcSession,
    'getAuthorizationHeader' | 'startLoginSilently'
  > | null
  /** For the side service alone: a token of the side service goes nowhere else. */
  sideServiceOpenId: OpenIdFetch
  /** From `/features` of the side service. */
  isScribeOffered: boolean
  /**
   * An account of the configured homeserver (D373): `ANALYTICS_URL`, the GIF
   * proxy and the public pages of the deployment serve it. An account of
   * another homeserver never sends them its token; its own ToM serves it.
   */
  isDeployment: boolean
  /**
   * Whether this account is the last of the deployment in the browser, at
   * its sign-out: the push subscription of the browser serves them all.
   */
  isLastAccount: () => Promise<boolean>
  /**
   * Leaves the call of another account of this browser: one call per
   * device (D131, D373). Called before the media of a call connects.
   */
  leaveOtherCalls: () => Promise<void>
}

/** The media of a call, connected once the call of another account is left. */
function oneCallPerDevice(
  media: CallMedia,
  leaveOtherCalls: () => Promise<void>
): CallMedia {
  return {
    ...media,
    connect: async (...args) => {
      await leaveOtherCalls()
      return media.connect(...args)
    }
  }
}

/**
 * The composition root of the session of an account: the adapters of the
 * Matrix client, of ToM and of the Twake services, given to the use cases.
 * `stop` signs out.
 */
export function wireChatApp(
  config: AppConfig,
  credentials: MatrixCredentials,
  matrix: MatrixServices,
  services: TwakeServices,
  {
    workplace,
    sso,
    sideServiceOpenId,
    isScribeOffered,
    isDeployment,
    isLastAccount,
    leaveOtherCalls
  }: WireOptions
): { app: ChatApp; stop: () => Promise<void> } {
  // ponytail: drop once every device has started after D518 (D531)
  clearRoomListCache(localStorage, credentials.userId)
  const getAuthorizationHeader = (): string =>
    `Bearer ${credentials.accessToken}`
  const tomUrl = services.tomServerUrl
  const sideServiceUrl = services.sideServiceUrl
  // The events go to the side service, which publishes them to the user
  // activity bridge (D404); ANALYTICS_URL overrides for the account of the
  // deployment. `/activity`, not `/analytics`: content blockers drop
  // `/analytics/event` (EasyPrivacy)
  const analyticsUrl =
    (isDeployment ? config.analyticsUrl : null) ??
    (sideServiceUrl ? `${sideServiceUrl}/activity` : null)
  const pushSubscriber = new BrowserPushSubscriber()
  const tasks =
    sso && config.twakeTasksUrl
      ? new TwakeTasks(config.twakeTasksUrl, sso)
      : undefined
  const app = createChatApp({
    chatRepository: matrix.chatRepository,
    timelines: matrix.timelines,
    messageSender: matrix.messageSender,
    scheduledMessages: matrix.scheduledMessages,
    driveSaves: matrix.driveSaves,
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
          openId: sideServiceOpenId
        })
      : new InMemoryAnalytics(),
    directory: tomUrl
      ? new TomDirectory(tomUrl, getAuthorizationHeader)
      : undefined,
    remotePeople: new RemoteTomPeople(() => matrix.session.getOpenIdToken()),
    ownUserId: credentials.userId,
    botProvisioning: sideServiceUrl
      ? new SideServiceBotProvisioning(sideServiceUrl, sideServiceOpenId)
      : undefined,
    suggestionsUserId: services.suggestionsUserId,
    sideServiceUserId: services.sideServiceUserId,
    assistantSuggestions: sideServiceUrl
      ? new SideServiceAssistantSuggestions(sideServiceUrl, sideServiceOpenId)
      : undefined,
    // The side service knows the owner by the token of the Twake SSO (D946):
    // another homeserver's side service never gets it
    botAccounts:
      isDeployment && sideServiceUrl && sso
        ? lazyBotAccounts(sideServiceUrl, botAuthorization(sso))
        : undefined,
    // An OpenID token, never the access token: the proxy is another service
    gifs:
      isDeployment && config.twakeProxyUrl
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
    commonSettingsUrl: services.commonSettings
      ? commonSettingsUrlFor(services.commonSettings, credentials.userId)
      : null,
    contactNamesCache: new StorageContactNamesCache(
      localStorage,
      credentials.userId
    ),
    notifier: new SpaceNotifier(
      new BrowserNotifier(localStorage, credentials.userId)
    ),
    searchIndex: matrix.searchIndex,
    serverSearch: matrix.serverSearch,
    // The choice covers the analytics alone: the error reports ask none (D40)
    consentStore: analyticsUrl ? matrix.consentStore : undefined,
    // The push gateway is the deployment's: another homeserver given the
    // subscription could push any text in the name of the app
    webPush:
      config.webPush && isDeployment
        ? {
            config: config.webPush,
            subscriber: pushSubscriber,
            pusher: matrix.pushPusher
          }
        : undefined,
    assistantQuestions: matrix.assistantQuestions,
    // Without them the screens hide the call button and never ring
    calls: config.isCallsEnabled ? matrix.calls : undefined,
    callMedia: config.isCallsEnabled
      ? oneCallPerDevice(lazyCallMedia(), leaveOtherCalls)
      : undefined,
    // What Meet does in a call beyond the media (D30), when it is there
    meetingActions: services.meet
      ? new MeetActions(services.meet.baseUrl)
      : undefined,
    meetFeatures: services.meet?.features ?? null,
    meetUrl: services.meet?.baseUrl ?? null,
    // One frame, shared by its host and the controls of the call (D657)
    // The Meet call frame is the Cozy intent alone; without a workplace the call stays native
    callFrame: pickCallFrame({ meet: Boolean(services.meet), workplace }),
    supportContact: services.supportContact,
    bansEnabled: services.bansEnabled,
    quietHoursEnabled: services.quietHoursEnabled,
    // The busy time of the people, with the access token of the Twake SSO
    calendarAvailability: config.twakeCalendarApiUrl
      ? new TwakeCalendarAvailability(
          config.twakeCalendarApiUrl,
          () =>
            twakeSsoOf(config)?.getAuthorizationHeader() ??
            Promise.resolve(null)
        )
      : undefined,
    presence: pausedWhileHidden(matrix.presence),
    polls: matrix.polls,
    forum: matrix.forum,
    ownProfile: matrix.ownProfile,
    drivePicker: workplace ? new TwakeDrivePicker(workplace) : undefined,
    driveFiles: workplace ? new TwakeDriveFiles(workplace) : undefined,
    // The stack of the workplace that serves Drive serves the assistant too
    scribe:
      workplace && config.isScribeEnabled && isScribeOffered
        ? new TwakeScribe(workplace)
        : undefined,
    // and sends the intent of the side panel to Twake Assistant (D933)
    assistantPanel: workplace ? new TwakeAssistantPanel(workplace) : undefined,
    // and sends the intent of the composer to Twake Mail (D65)
    mailComposer: workplace ? new TwakeMailComposer(workplace) : undefined,
    // and answers the intent of Twake Mail that Chat serves (SHARE e-mails)
    intentFetch: workplace ? stackFetch(workplace) : undefined,
    // and the one of the form of a new event to Twake Calendar (D672)
    meetingScheduler: workplace
      ? new TwakeCalendarScheduler(workplace)
      : undefined,
    // and the one of the form of a new task to Twake Tasks (ToM-Private#13)
    taskCreator: workplace ? new TwakeTaskCreator(workplace) : undefined,
    // and the cards of tasks read and edit Tasks with the token of the SSO
    taskReader: tasks,
    taskEditor: tasks,
    // and the card of a Drive share reads it with its sharecode alone: no SSO
    driveShareReader: config.twakeDriveUrl ? lazyDriveShareReader : undefined
  })
  const stop = async (): Promise<void> => {
    app.settings.analyticsConsent?.end()
    await app.calls.callControls?.leave('pointer')
    // Synapse drops the pusher with the device; the browser stops receiving
    // with the last account
    if (isDeployment && (await isLastAccount())) {
      await pushSubscriber.unsubscribe().catch(() => undefined)
    }
    await matrix.session.signOut()
  }
  return { app, stop }
}
