import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { HttpAnalytics } from '@/adapters/analytics/HttpAnalytics'
import { TwakeAssistantPanel } from '@/adapters/assistant/TwakeAssistantPanel'
import { TwakeScribe } from '@/adapters/assistant/TwakeScribe'
import { BrowserNotifier } from '@/adapters/browser/BrowserNotifier'
import { BrowserPushSubscriber } from '@/adapters/browser/BrowserPushSubscriber'
import { StorageContactNamesCache } from '@/adapters/browser/StorageContactNamesCache'
import { clearRoomListCache } from '@/adapters/browser/StorageRoomListCache'
import { TeamsTabNotifier } from '@/adapters/browser/TeamsTabNotifier'
import { pausedWhileHidden } from '@/adapters/browser/pausedWhileHidden'
import { TwakeCalendarAvailability } from '@/adapters/calendar/TwakeCalendarAvailability'
import { TwakeCalendarScheduler } from '@/adapters/calendar/TwakeCalendarScheduler'
import { TwakeDriveFiles } from '@/adapters/drive/TwakeDriveFiles'
import { TwakeDrivePicker } from '@/adapters/drive/TwakeDrivePicker'
import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { stackFetch } from '@/adapters/drive/stackFetch'
import { lazyCallMedia } from '@/adapters/livekit/lazyCallMedia'
import { TwakeMailComposer } from '@/adapters/mail/TwakeMailComposer'
import { HttpLastRequests } from '@/adapters/matrix/HttpLastRequests'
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
import { keepRoomList } from '@/application/useCases/keepRoomList'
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
import { isTeamsTab } from './teamsTab'
import { twakeSsoOf } from './twakeSso'

const lazyDriveShareReader: DriveShareReader = {
  readShare: async ref => {
    const { TwakeDriveShareReader } =
      await import('@/adapters/drive/TwakeDriveShareReader')
    return new TwakeDriveShareReader().readShare(ref)
  }
}

export interface WireOptions {
  workplace: WorkplaceStack | null
  sso?: Pick<
    TwakeOidcSession,
    'getAuthorizationHeader' | 'startLoginSilently'
  > | null
  sideServiceOpenId: OpenIdFetch
  isScribeOffered: boolean
  isDeployment: boolean
  isLastAccount: () => Promise<boolean>
  leaveOtherCalls: () => Promise<void>
}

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
  clearRoomListCache(localStorage, credentials.userId)
  const getAuthorizationHeader = (): string =>
    `Bearer ${credentials.accessToken}`
  const tomUrl = services.tomServerUrl
  const sideServiceUrl = services.sideServiceUrl
  const analyticsUrl =
    (isDeployment ? config.analyticsUrl : null) ??
    (sideServiceUrl ? `${sideServiceUrl}/activity` : null)
  const isInTeams = isTeamsTab()
  const PageNotifier = isInTeams ? TeamsTabNotifier : BrowserNotifier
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
    roomList: keepRoomList(matrix.roomList),
    roomManagement: matrix.roomManagement,
    lastRequests: new HttpLastRequests(credentials),
    encryption: matrix.encryption,
    verification: matrix.verification,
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
    botAccounts:
      isDeployment && sideServiceUrl && sso
        ? lazyBotAccounts(sideServiceUrl, botAuthorization(sso))
        : undefined,
    gifs:
      isDeployment && config.twakeProxyUrl
        ? new TwakeProxyGifs(config.twakeProxyUrl, () =>
            matrix.session.getOpenIdToken()
          )
        : undefined,
    recoveryVault: tomUrl
      ? new TomRecoveryVault(tomUrl, getAuthorizationHeader)
      : undefined,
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
      new PageNotifier(localStorage, credentials.userId)
    ),
    searchIndex: matrix.searchIndex,
    serverSearch: matrix.serverSearch,
    consentStore: analyticsUrl ? matrix.consentStore : undefined,
    webPush:
      config.webPush && isDeployment && !isInTeams
        ? {
            config: config.webPush,
            subscriber: pushSubscriber,
            pusher: matrix.pushPusher
          }
        : undefined,
    assistantQuestions: matrix.assistantQuestions,
    calls: config.isCallsEnabled ? matrix.calls : undefined,
    callMedia: config.isCallsEnabled
      ? oneCallPerDevice(lazyCallMedia(), leaveOtherCalls)
      : undefined,
    meetingActions: services.meet
      ? new MeetActions(services.meet.baseUrl)
      : undefined,
    meetFeatures: services.meet?.features ?? null,
    meetUrl: services.meet?.baseUrl ?? null,
    callFrame: pickCallFrame({ meet: Boolean(services.meet), workplace }),
    supportContact: services.supportContact,
    bansEnabled: services.bansEnabled,
    quietHoursEnabled: services.quietHoursEnabled,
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
    scribe:
      workplace && config.isScribeEnabled && isScribeOffered
        ? new TwakeScribe(workplace)
        : undefined,
    assistantPanel: workplace ? new TwakeAssistantPanel(workplace) : undefined,
    mailComposer: workplace ? new TwakeMailComposer(workplace) : undefined,
    intentFetch: workplace ? stackFetch(workplace) : undefined,
    meetingScheduler: workplace
      ? new TwakeCalendarScheduler(workplace)
      : undefined,
    taskCreator: workplace ? new TwakeTaskCreator(workplace) : undefined,
    taskReader: tasks,
    taskEditor: tasks,
    driveShareReader: config.twakeDriveUrl ? lazyDriveShareReader : undefined
  })
  const stop = async (): Promise<void> => {
    app.settings.analyticsConsent?.end()
    await app.calls.callControls?.leave('pointer')
    if (isDeployment && (await isLastAccount())) {
      await pushSubscriber.unsubscribe().catch(() => undefined)
    }
    await matrix.session.signOut()
  }
  return { app, stop }
}
