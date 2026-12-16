/**
 * The registry of every custom Matrix type the app writes or reads, and of
 * every key it keeps in the storage of the browser. These formats outlive any
 * build: add a new one here, never as a local constant (DECISION.md, #743).
 * `src/adapters/matrix/sdkTypes.d.ts` types the SDK from the contents below.
 *
 * "Read by" names the other repositories that depend on a format: ToM (public
 * pages D112, bots), Hermes (the assistant), `synapse-module/` (the listener).
 */
import { type ComposerStyle } from './composerStyle'
import { type ArchivedRoom } from './roomArchive'
import { type SavedRef } from './savedMessages'
import { type ScribePrompt } from './scribe'
import { type ThreadPrefEntry } from './threadFollow'

/* ------------------------------ account data ------------------------------ */

/** Account data. Whether the receipts of the user are private (D55). */
export const PRIVATE_RECEIPTS_TYPE = 'app.twake.chat.private_receipts'
export interface EnabledContent {
  enabled: boolean
}

/** Account data. Whether animated images play by themselves (D227). */
export const AUTOPLAY_TYPE = 'app.twake.chat.autoplay'

/**
 * Account data. Whether the Scribe translates the messages of others by
 * itself, and into which language (D617). Absent or malformed: off.
 */
export const AUTO_TRANSLATE_TYPE = 'app.twake.chat.auto_translate'
export interface AutoTranslateContent {
  enabled: boolean
  /** Written with `enabled: true` only. */
  prompt?: ScribePrompt
}

/**
 * Account data. The composer the user chose, on every device (D681). Absent
 * or malformed: the new one.
 */
export const COMPOSER_STYLE_TYPE = 'app.twake.chat.composer_style'
export interface ComposerStyleContent {
  style: ComposerStyle
}

/**
 * Account data. When the user is told (D764): `NotificationSchedule`. Read by
 * `synapse-module/twake_quiet_hours.py`, which turns the master push rule on
 * outside the hours. Absent or malformed: no schedule.
 */
export const NOTIFICATION_SCHEDULE_TYPE = 'app.twake.chat.notification_schedule'

/**
 * Account data. The steps of the first-run dialog the user has seen, by id,
 * on every browser: `{ seen: string[] }`. Absent or malformed: none. ToM has
 * no write endpoint, so the Matrix account data carries it (D418).
 */
export const PERSONALIZED_TYPE = 'app.twake.chat.personalized'
export interface PersonalizedContent {
  seen: string[]
}

/** Account data. Whether the questions of the assistant float over the app (D193). */
export const QUESTION_POPUPS_TYPE = 'app.twake.chat.question_popups'

/** Account data. The questions of the assistant the user closed on their card (D193). */
export const DISMISSED_QUESTIONS_TYPE = 'app.twake.chat.dismissed_questions'

/** Account data. The messages the user saved, ids only (D59). */
export const SAVED_MESSAGES_TYPE = 'app.twake.chat.saved_messages'
export interface SavedMessagesContent {
  messages: SavedRef[]
}

/** Account data. The chats the user deleted for themselves (D186). */
export const DELETED_CHATS_TYPE = 'app.twake.chat.deleted_chats'

/**
 * Room account data. The messages whose file Chat saved to Twake Drive, event
 * ids only, the newest last, 500 at most (D904).
 */
export const DRIVE_SAVES_TYPE = 'app.twake.chat.drive_saves'
export interface DriveSavesContent {
  event_ids: string[]
}

/** Account data. The folders of the user, in order (D348). */
export const FOLDERS_TYPE = 'app.twake.chat.folders'
export interface FoldersContent {
  folders: object[]
}

/** Account data. What the user chose for threads: follow, unfollow, mute (D60). */
export const THREAD_PREFS_TYPE = 'app.twake.chat.thread_prefs'
export interface ThreadPrefsContent {
  threads: ThreadPrefEntry[]
}

/**
 * Account data. « Advanced settings » of each room: desktop notifications
 * (`desktop: false` while off), follow every thread, badge every new
 * message. A room left with no key is not in the map.
 */
export const ROOM_NOTIFICATION_PREFS_TYPE =
  'app.twake.chat.room_notification_prefs'
export interface RoomNotificationPrefsContent {
  /** By room id; another client may have written anything in an entry. */
  rooms: Record<string, unknown>
}

/** Account data. `{ room_id }` of the notes room of the user, found again on every device. Read by: notesRoom. */
export const NOTES_ROOM_ACCOUNT_DATA = 'app.twake.chat.notes_room'

/** Account data. The rooms the user left (D76). */
export const ARCHIVE_TYPE = 'app.twake.chat.archived_rooms'
export interface ArchiveContent {
  rooms: ArchivedRoom[]
}

/**
 * Account data. What the app changed in `m.direct` for a person, to undo it
 * (PR #1379): the rooms it added, each under the person (`left`:
 * only where an earlier version left one, never written now). Read by: no screen, the record is for a way back.
 */
export const DIRECT_MIGRATED_TYPE = 'app.twake.chat.direct_migrated'
export interface DirectMigratedContent {
  added: Record<string, string>
  left?: Record<string, string>
}

/** Account data. The analytics choice (D26). Read by: the analytics server. */
export const ANALYTICS_CONSENT_TYPE = 'app.twake.chat.analytics_consent'
export interface AnalyticsConsentContent {
  granted: boolean
  at: string
}

/**
 * Profile field (MSC4133, spec v1.16): `true` while Do not disturb is on
 * (D652, D893), absent otherwise. Read by: the others, for the moon.
 */
export const DO_NOT_DISTURB_PROFILE_FIELD = 'app.twake.chat.do_not_disturb'

/* ------------------------------- room state ------------------------------- */

/** State, key ''. Its owner turned the GIFs off (D146). */
export const GIFS_STATE_TYPE = 'app.twake.chat.gifs'

/** State, key ''. Its owner turned the Scribe on in an encrypted room (D215). */
export const SCRIBE_STATE_TYPE = 'app.twake.chat.scribe'

/**
 * State, key ''. Its owner turned the public web page on (D178).
 * Read by: ToM (module `public-pages`, D112).
 */
export const PUBLIC_PAGE_STATE_TYPE = 'app.twake.chat.public_page'

/** State, key ''. How the page of a Broadcast looks (D90). Read by: ToM. */
export const PAGE_STYLE_TYPE = 'app.twake.chat.page_style'
export interface PageStyleContent {
  cover_url?: string
  accent_color?: string
}

/**
 * State, keyed by the user who asks. A request to bring an assistant in
 * (D132). Read by: Hermes, the harness.
 */
export const ASSISTANT_REQUEST_TYPE = 'app.twake.chat.assistant_request'
export interface AssistantRequestContent {
  assistant_id: string
  requested: boolean
  ts: number
}

/**
 * State, keyed by the member who answers: one answer per assistant in
 * `answers` (D156); the flat fields are for the harness of before.
 * Read by: Hermes, the harness.
 */
export const ASSISTANT_CONSENT_TYPE = 'app.twake.chat.assistant_consent'
export interface AssistantConsentContent extends Record<string, unknown> {
  answers: Record<string, { accepted: boolean; ts?: number }>
  assistant_id: string
  accepted: boolean
  ts: number
}

/** State, keyed by the thread root. A thread marked resolved (D56). */
export const THREAD_RESOLVED = 'app.twake.chat.thread_resolved'
export interface ThreadResolvedContent {
  resolved: boolean
}

/** State (MatrixRTC). Who is in the call of the room; the SDK types it. */
export const CALL_MEMBER_TYPE = 'org.matrix.msc3401.call.member'

/** Event (D418, D108: in the clear). The call its caller ends: one line of the conversation. Read by: readMessages. */
export const CALL_LINE_TYPE = 'app.twake.chat.call'

/** State (MSC4332). The commands a bot announces. Read by: bots, Hermes. */
export const BOT_COMMANDS_TYPE = 'org.matrix.msc4332.commands'

/* ------------------------- types of `m.room.create` ------------------------ */

/** The `type` of the `m.room.create` of a voice room (D61). */
export const VOICE_ROOM_TYPE = 'app.twake.chat.voice_room'

/** The `type` of the `m.room.create` of the notes room of the user, alone in it (« My notes (you) »). Read by: notesRoom. */
export const NOTES_ROOM_TYPE = 'app.twake.chat.notes'

/** The `type` of the `m.room.create` of a Broadcast (D90). Read by: ToM. */
export const PAGE_ROOM_TYPE = 'app.twake.chat.page'

/** The `type` of the `m.room.create` of a forum room: feedback posts that people vote for. Read by: forum. */
export const FORUM_ROOM_TYPE = 'app.twake.chat.forum'

/* ------------------- event types and keys of a content -------------------- */

/** Field of the content of the root of a post, `{ title, kind }`, beside its plain `body`. Read by: forum. */
export const FORUM_POST_FIELD = 'app.twake.chat.forum_post'

/**
 * State, keyed by the id of the root of a post: `ForumStatusContent`. Also the
 * field of the `m.notice` that tells the thread of the post of a change. Read
 * by: forum.
 */
export const FORUM_STATUS_TYPE = 'app.twake.chat.forum_status'
export interface ForumStatusContent {
  status: string
}

/** The ring of a call under its unstable name (MSC4075), beside `m.rtc.notification`. */
export const RTC_NOTIFICATION_UNSTABLE = 'org.matrix.msc4075.rtc.notification'

export const POLL_START = 'org.matrix.msc3381.poll.start'
export const POLL_RESPONSE = 'org.matrix.msc3381.poll.response'
export const POLL_END = 'org.matrix.msc3381.poll.end'
export const POLL_DISCLOSED = 'org.matrix.msc3381.poll.disclosed'
export const POLL_UNDISCLOSED = 'org.matrix.msc3381.poll.undisclosed'
/** Polls (MSC3381), sent under the unstable names, read under both (D54). */
export const POLL_TEXT = 'org.matrix.msc1767.text'
/**
 * Key of a poll start (beside `kind`): `true` when Twake Chat hides who voted
 * (D573). Other clients ignore it; the sender of a vote stays visible to
 * the members.
 */
export const POLL_ANONYMOUS_KEY = 'app.twake.chat.anonymous'

/** Key of a message content (MSC3245): a voice message (D54). */
export const VOICE_KEY = 'org.matrix.msc3245.voice'
/** Key of a message content (MSC1767): the audio and its waveform (D54). */
export const AUDIO_KEY = 'org.matrix.msc1767.audio'
/** Key of a message content (MSC3488): a location, read under the unstable name. */
export const LOCATION_KEY = 'org.matrix.msc3488.location'
/** Key of a message content: the files sent together as one batch. */
export const BATCH_KEY = 'app.twake.chat.batch'
/** Key of a message content (MSC4332): the command the message runs. Read by: bots. */
export const BOT_COMMAND_KEY = 'org.matrix.msc4332.command'
/** Key of a message content: marks the root of the thread of a call (D105). */
export const CALL_THREAD_KEY = 'app.twake.chat.call_thread'
/** Key of a message content: marks the copy made by a forward (`{}`). Read by: the message bubble. */
export const FORWARDED_KEY = 'app.twake.chat.forwarded'
/**
 * Key of a message content: the meeting of Twake Calendar the text announces,
 * drawn as a card (D769, updates D672). The text stays its fallback.
 * MSC4496 (`m.calendar.event`) and MSC4569 (calendar rooms) are open, with
 * no implementation, and describe a calendar kept in Matrix: not followed.
 */
export const MEETING_KEY = 'app.twake.chat.meeting'
export interface MeetingContent {
  uid: string
  title: string
  /** ISO 8601; midnight UTC for an all-day event, its end excluded. */
  start: string
  end: string
  all_day: boolean
  /** IANA zone the event was set in; empty when Calendar gave none. */
  time_zone: string
  video_conference_url: string | null
  url: string | null
  /**
   * Every attendee, the organizer too: a Matrix id (null when the address
   * book of the sender did not know them) and a name; never an address,
   * which every member reads. A key of v1 has none: read as nobody.
   */
  attendees: { user_id: string | null; name: string | null }[]
  /** A series picked in Calendar; absent for a meeting that happens once. */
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
/** Key of a message content: sent without a notification (silent message). */
export const SILENT_KEY = 'app.twake.chat.silent'
/**
 * Key of a message content: a yes/no question of the assistant (D96).
 * Read by: Hermes, which writes it.
 */
export const QUESTION_KEY = 'app.twake.assistant.question'

/** Content key of a message the owner of a supervised bot account wrote (D946). */
export const SENT_BY_OWNER_KEY = 'app.twake.bot.sent_by_owner'
/** The prefix of every key of a content written by the app. */
export const TWAKE_KEY_PREFIX = 'app.twake.'

/* ----------------------------- push and rules ------------------------------ */

/** Push rule id. Rings for a call. */
export const CALL_RING_RULE = 'app.twake.chat.call_ring'
/** Push rule id. The ring rule of before: removed where found. */
export const CALL_RING_LEGACY_RULE = 'app.twake.chat.call_ring_legacy'
/** Push rule id. Notifies, no ring, for a call started without ringing. */
export const CALL_QUIET_RULE = 'app.twake.chat.call_quiet'
/** Push rule id. The same under the legacy `call.notify` names. */
export const CALL_QUIET_LEGACY_RULE = 'app.twake.chat.call_quiet_legacy'
/** Push rule id. A request to bring an assistant in. */
export const ASSISTANT_REQUEST_RULE = 'app.twake.chat.assistant_request'
/** Prefix of the push rule id of a thread (D60); the thread id follows. */
export const THREAD_RULE_PREFIX = 'app.twake.chat.thread.'
/**
 * Prefix of the push rule id of « Mobile notifications » off for a room; the
 * room id follows. An override rule with no action on `m.room.*`: the server
 * pushes no message of the room, the ring of a call still.
 */
export const PUSH_OFF_RULE_PREFIX = 'app.twake.chat.push_off.'
/**
 * Override rule. `app.twake.chat.suppress_room_mention.<roomId>`: « Suppress
 * @room », an `@room` of the room (`content.m\.mentions.room`) is an ordinary
 * message; its actions follow the level of the room.
 */
export const SUPPRESS_ROOM_MENTION_RULE_PREFIX =
  'app.twake.chat.suppress_room_mention.'
/** The `app_id` of the pusher of the web app. Read by: the push gateway. */
export const DEFAULT_PUSH_APP_ID = 'app.twake.web.chat'

/* ------------------------------- well-known -------------------------------- */

/** Well-known. The ToM server. */
export const WELL_KNOWN_TOM = 'app.twake.tom'
/** Well-known. The switches of the app (invitations, profile updates). */
export const WELL_KNOWN_CHAT = 'app.twake.chat'
/** Well-known. The federated identity servers. */
export const WELL_KNOWN_FEDERATED_IDENTITY =
  'app.twake.federated_identity_services'
/** Well-known (MSC4143). The LiveKit foci of the calls. */
export const WELL_KNOWN_RTC_FOCI = 'org.matrix.msc4143.rtc_foci'
/** Feature flag of `/versions` (MSC4140): the homeserver has delayed events. */
export const DELAYED_EVENTS_FLAG = 'org.matrix.msc4140'

/* ----------------------------- browser storage ----------------------------- */

/**
 * Every key the app keeps in `localStorage` or `sessionStorage`, with the
 * format of its value. A prefix ends with `:` and is followed by an id.
 * Nothing here is shared with another service.
 */
export const STORAGE_KEYS = {
  /** The room list an older version kept, per account: removed (D518) */
  rooms: 'twake-chat.rooms:',
  /** The names the user gave their contacts, per account (D302) */
  contactNames: 'twake-chat.contact-names:',
  display: 'twake-chat.display',
  /** The keys of Settings › Shortcuts chosen on this device. */
  shortcuts: 'twake-chat.shortcuts',
  foldedSpaces: 'twake-chat.folded-spaces',
  foldedSections: 'twake-chat.folded-sections',
  /** The chip of the room list chosen in this tab, per account: `all`, a built-in or `folder:<name>` (sessionStorage). */
  roomListView: 'twake-chat.room-list-view',
  driveReopen: 'twake-chat.drive-reopen',
  question: 'twake-chat.question',
  answered: 'twake-chat.answered:',
  draft: 'twake-chat.draft:',
  /** The BroadcastChannel that carries a draft to the other tabs (D512) */
  draftsChannel: 'twake-chat.drafts',
  localLanguage: 'twake-chat.local-language',
  localTheme: 'twake-chat.local-theme',
  /** The Development section of the Settings was revealed on this device (D658): `'true'`. */
  devRevealed: 'twake-chat.dev.revealed',
  /** Trial switch of this device, the Meet call in a frame (D658): `'true'`. */
  devMeetIframe: 'twake-chat.dev.meetIframe',
  /** Trial switch of this device, the Meet call as a Cozy intent: `'true'`. */
  recentEmojis: 'twake-chat.recent-emojis',
  personalized: 'twake-chat.personalized',
  seenDevices: 'twake-chat.seenDevices:',
  /** The « verify this device » banner was closed, per account: `'true'`. */
  verifyBannerDismissed: 'twake-chat.verify-banner-dismissed:',
  /** One per kind of device: what a call starts on (D573). */
  callDevice: 'twake-chat.call-device.',
  /**
   * The blur of the camera in calls, as Meet keeps it: `{"type":"blur","blurRadius":10|20}`,
   * absent for none (#1115).
   */
  callBackground: 'twake-chat.call-background',
  /** Cache of the push worker: the button of a ring, for the page it opens (D578). */
  answerCall: 'twake-chat.answer-call',
  ssoState: 'twake-chat.sso-state',
  returnTo: 'twake-chat.return-to',
  noAutoSignIn: 'twake-chat.no-auto-sign-in',
  sessionEnded: 'twake-chat.session-ended',
  signInUser: 'twake-chat.sign-in-user',
  takeOver: 'twake-chat.take-over',
  twakeSsoTried: 'twake-chat.twake-sso-tried',
  notifications: 'twake-chat.notifications',
  /** Epoch ms until which the notification prompt stays hidden on this device. */
  notificationPromptSnoozed: 'twake-chat.notification-prompt-snoozed',
  openRoom: 'twake-chat.open-room',
  closeCall: 'twake-chat.close-call',
  mediaToken: 'twake-chat.media-token',
  mediaTokenRequest: 'twake-chat.media-token-request',
  thumbnailCache: 'twake-chat.thumbnails:',
  ring: 'twake-chat.ring',
  /** The anonymous visit of the analytics, shared by the tabs: `{ id, lastAt }` (D805). */
  analyticsVisit: 'twake-chat.analytics-visit',
  /** The ISO week this browser last told its options, `2026-W48`. */
  analyticsSnapshot: 'twake-chat.analytics-snapshot'
} as const
