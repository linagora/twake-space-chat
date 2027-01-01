import { type ComposerStyle } from './composerStyle'
import { type ArchivedRoom } from './roomArchive'
import { type SavedRef } from './savedMessages'
import { type ScribePrompt } from './scribe'
import { type ThreadPrefEntry } from './threadFollow'

export const PRIVATE_RECEIPTS_TYPE = 'app.twake.chat.private_receipts'
export interface EnabledContent {
  enabled: boolean
}

export const AUTOPLAY_TYPE = 'app.twake.chat.autoplay'

export const AUTO_TRANSLATE_TYPE = 'app.twake.chat.auto_translate'
export interface AutoTranslateContent {
  enabled: boolean
  prompt?: ScribePrompt
}

export const COMPOSER_STYLE_TYPE = 'app.twake.chat.composer_style'
export interface ComposerStyleContent {
  style: ComposerStyle
}

export const NOTIFICATION_SCHEDULE_TYPE = 'app.twake.chat.notification_schedule'

export const PERSONALIZED_TYPE = 'app.twake.chat.personalized'
export interface PersonalizedContent {
  seen: string[]
}

export const QUESTION_POPUPS_TYPE = 'app.twake.chat.question_popups'

export const DISMISSED_QUESTIONS_TYPE = 'app.twake.chat.dismissed_questions'

export const SAVED_MESSAGES_TYPE = 'app.twake.chat.saved_messages'
export interface SavedMessagesContent {
  messages: SavedRef[]
}

export const DELETED_CHATS_TYPE = 'app.twake.chat.deleted_chats'

export const DRIVE_SAVES_TYPE = 'app.twake.chat.drive_saves'
export interface DriveSavesContent {
  event_ids: string[]
}

export const FOLDERS_TYPE = 'app.twake.chat.folders'
export const BOT_SCOPES_TYPE = 'app.twake.bot.scopes'
export interface FoldersContent {
  folders: object[]
}

export const THREAD_PREFS_TYPE = 'app.twake.chat.thread_prefs'
export interface ThreadPrefsContent {
  threads: ThreadPrefEntry[]
}

export const ROOM_NOTIFICATION_PREFS_TYPE =
  'app.twake.chat.room_notification_prefs'
export interface RoomNotificationPrefsContent {
  rooms: Record<string, unknown>
}

export const NOTES_ROOM_ACCOUNT_DATA = 'app.twake.chat.notes_room'

export const ARCHIVE_TYPE = 'app.twake.chat.archived_rooms'
export interface ArchiveContent {
  rooms: ArchivedRoom[]
}

export const DIRECT_MIGRATED_TYPE = 'app.twake.chat.direct_migrated'
export interface DirectMigratedContent {
  added: Record<string, string>
  left?: Record<string, string>
}

export const ANALYTICS_CONSENT_TYPE = 'app.twake.chat.analytics_consent'
export interface AnalyticsConsentContent {
  granted: boolean
  at: string
}

export const DO_NOT_DISTURB_PROFILE_FIELD = 'app.twake.chat.do_not_disturb'

export const GIFS_STATE_TYPE = 'app.twake.chat.gifs'

export const SCRIBE_STATE_TYPE = 'app.twake.chat.scribe'

export const PUBLIC_PAGE_STATE_TYPE = 'app.twake.chat.public_page'

export const PAGE_STYLE_TYPE = 'app.twake.chat.page_style'
export interface PageStyleContent {
  cover_url?: string
  accent_color?: string
}

export const ASSISTANT_REQUEST_TYPE = 'app.twake.chat.assistant_request'
export interface AssistantRequestContent {
  assistant_id: string
  requested: boolean
  ts: number
}

export const ASSISTANT_CONSENT_TYPE = 'app.twake.chat.assistant_consent'
export interface AssistantConsentContent extends Record<string, unknown> {
  answers: Record<string, { accepted: boolean; ts?: number }>
  assistant_id: string
  accepted: boolean
  ts: number
}

export const THREAD_RESOLVED = 'app.twake.chat.thread_resolved'
export interface ThreadResolvedContent {
  resolved: boolean
}

export const CALL_MEMBER_TYPE = 'org.matrix.msc3401.call.member'

export const CALL_LINE_TYPE = 'app.twake.chat.call'

export const BOT_COMMANDS_TYPE = 'org.matrix.msc4332.commands'

export const VOICE_ROOM_TYPE = 'app.twake.chat.voice_room'

export const NOTES_ROOM_TYPE = 'app.twake.chat.notes'

export const PAGE_ROOM_TYPE = 'app.twake.chat.page'

export const FORUM_ROOM_TYPE = 'app.twake.chat.forum'

export const FORUM_POST_FIELD = 'app.twake.chat.forum_post'

export const FORUM_STATUS_TYPE = 'app.twake.chat.forum_status'
export interface ForumStatusContent {
  status: string
}

export const RTC_NOTIFICATION_UNSTABLE = 'org.matrix.msc4075.rtc.notification'

export const POLL_START = 'org.matrix.msc3381.poll.start'
export const POLL_RESPONSE = 'org.matrix.msc3381.poll.response'
export const POLL_END = 'org.matrix.msc3381.poll.end'
export const POLL_DISCLOSED = 'org.matrix.msc3381.poll.disclosed'
export const POLL_UNDISCLOSED = 'org.matrix.msc3381.poll.undisclosed'
export const POLL_TEXT = 'org.matrix.msc1767.text'
export const POLL_ANONYMOUS_KEY = 'app.twake.chat.anonymous'

export const VOICE_KEY = 'org.matrix.msc3245.voice'
export const AUDIO_KEY = 'org.matrix.msc1767.audio'
export const LOCATION_KEY = 'org.matrix.msc3488.location'
export const BATCH_KEY = 'app.twake.chat.batch'
export const BOT_COMMAND_KEY = 'org.matrix.msc4332.command'
export const CALL_THREAD_KEY = 'app.twake.chat.call_thread'
export const FORWARDED_KEY = 'app.twake.chat.forwarded'
export const MEETING_KEY = 'app.twake.chat.meeting'
export interface MeetingContent {
  uid: string
  title: string
  start: string
  end: string
  all_day: boolean
  time_zone: string
  video_conference_url: string | null
  url: string | null
  attendees: { user_id: string | null; name: string | null }[]
  recurrence?: {
    rrule: string
    exdates: string[]
    overrides: {
      recurrence_id: string
      start: string
      end: string
      cancelled: boolean
    }[]
  }
}
export const SILENT_KEY = 'app.twake.chat.silent'
export const QUESTION_KEY = 'app.twake.assistant.question'

export const SENT_BY_OWNER_KEY = 'app.twake.bot.sent_by_owner'
export const TWAKE_KEY_PREFIX = 'app.twake.'

export const CALL_RING_RULE = 'app.twake.chat.call_ring'
export const CALL_RING_LEGACY_RULE = 'app.twake.chat.call_ring_legacy'
export const CALL_QUIET_RULE = 'app.twake.chat.call_quiet'
export const CALL_QUIET_LEGACY_RULE = 'app.twake.chat.call_quiet_legacy'
export const ASSISTANT_REQUEST_RULE = 'app.twake.chat.assistant_request'
export const THREAD_RULE_PREFIX = 'app.twake.chat.thread.'
export const PUSH_OFF_RULE_PREFIX = 'app.twake.chat.push_off.'
export const SUPPRESS_ROOM_MENTION_RULE_PREFIX =
  'app.twake.chat.suppress_room_mention.'
export const DEFAULT_PUSH_APP_ID = 'app.twake.web.chat'

export const WELL_KNOWN_TOM = 'app.twake.tom'
export const WELL_KNOWN_CHAT = 'app.twake.chat'
export const WELL_KNOWN_FEDERATED_IDENTITY =
  'app.twake.federated_identity_services'
export const WELL_KNOWN_RTC_FOCI = 'org.matrix.msc4143.rtc_foci'
export const DELAYED_EVENTS_FLAG = 'org.matrix.msc4140'

export const STORAGE_KEYS = {
  rooms: 'twake-chat.rooms:',
  contactNames: 'twake-chat.contact-names:',
  display: 'twake-chat.display',
  shortcuts: 'twake-chat.shortcuts',
  foldedSpaces: 'twake-chat.folded-spaces',
  foldedSections: 'twake-chat.folded-sections',
  roomListView: 'twake-chat.room-list-view',
  forumHideDone: 'twake-chat.forum-hide-done',
  driveReopen: 'twake-chat.drive-reopen',
  question: 'twake-chat.question',
  answered: 'twake-chat.answered:',
  draft: 'twake-chat.draft:',
  draftsChannel: 'twake-chat.drafts',
  localLanguage: 'twake-chat.local-language',
  localTheme: 'twake-chat.local-theme',
  themeMode: 'mui-mode',
  devRevealed: 'twake-chat.dev.revealed',
  devMeetIframe: 'twake-chat.dev.meetIframe',
  recentEmojis: 'twake-chat.recent-emojis',
  personalized: 'twake-chat.personalized',
  seenDevices: 'twake-chat.seenDevices:',
  verifyBannerDismissed: 'twake-chat.verify-banner-dismissed:',
  callDevice: 'twake-chat.call-device.',
  callBackground: 'twake-chat.call-background',
  answerCall: 'twake-chat.answer-call',
  ssoState: 'twake-chat.sso-state',
  returnTo: 'twake-chat.return-to',
  noAutoSignIn: 'twake-chat.no-auto-sign-in',
  sessionEnded: 'twake-chat.session-ended',
  signInUser: 'twake-chat.sign-in-user',
  takeOver: 'twake-chat.take-over',
  twakeSsoTried: 'twake-chat.twake-sso-tried',
  teamsTab: 'twake-chat.teams-tab',
  teamsPusher: 'twake-chat.teams-pusher:',
  teamsHomeserver: 'twake-chat.teams-homeserver:',
  notifications: 'twake-chat.notifications',
  notificationPromptSnoozed: 'twake-chat.notification-prompt-snoozed',
  workerFiles: 'twake-chat.worker-files',
  openRoom: 'twake-chat.open-room',
  closeCall: 'twake-chat.close-call',
  mediaToken: 'twake-chat.media-token',
  mediaTokenRequest: 'twake-chat.media-token-request',
  thumbnailCache: 'twake-chat.thumbnails:',
  ring: 'twake-chat.ring',
  analyticsVisit: 'twake-chat.analytics-visit',
  analyticsSnapshot: 'twake-chat.analytics-snapshot'
} as const
