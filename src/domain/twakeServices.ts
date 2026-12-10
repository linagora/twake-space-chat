/**
 * What the homeserver tells about the Twake services around it, in its
 * `/.well-known/matrix/client`.
 */
export interface TwakeServices {
  /** `t.server`: the ToM server (contacts, user info, invitations). */
  tomServerUrl: string | null
  tomServerName: string | null
  /** `m.identity_server`. */
  identityServerUrl: string | null
  /** `m.federated_identity_services`. */
  federatedIdentityServiceUrls: string[]
  /**
   * `org.matrix.msc4143.rtc_foci`: the MatrixRTC token service of the calls,
   * which gives the LiveKit URL and a token.
   */
  liveKitUrl: string | null
  /**
   * `app.twake.chat.meet`: Meet behind the calls (D30), for what it does in
   * a call beyond the media; null without it.
   */
  meet: MeetService | null
  /**
   * `app.twake.chat.side_service`, or the former `app.twake.chat.assistants`
   * (D405): the base URL of twake-chat-side-service, which relays the
   * assistant of the user to the harness and receives the analytics; null
   * without it, and then neither shows.
   */
  sideServiceUrl: string | null
  /** `app.twake.chat`. */
  invitationsEnabled: boolean
  /** The user may change their Matrix profile (name, avatar) from the app. */
  profileUpdatesAllowed: boolean
  /** `app.twake.chat.enable_bans`: bans in the members of a room (B2C); off when absent (D252). */
  bansEnabled: boolean
  /**
   * `app.twake.chat.quiet_hours`: the homeserver runs the module that applies
   * the notification schedule (D764); off when absent, and then the settings
   * do not offer one (D768).
   */
  quietHoursEnabled: boolean
  /**
   * `app.twake.chat.scribe_plans`: the side service serves `GET /features`,
   * the Scribe of the plan of each user; off when absent, and then
   * SCRIBE_ENABLED decides alone.
   */
  scribePlans: boolean
  supportContact: string | null
  /**
   * `app.twake.chat.suggestions_user_id`: the Matrix user that listens to
   * the channels that are not encrypted to suggest actions (D74); null
   * without it, and then nothing about suggestions shows.
   */
  suggestionsUserId: string | null
  /**
   * `app.twake.chat.side_service.user_id`: the appservice account of the side
   * service, which posts the outputs of Meet in the thread of a call; invited
   * to the room when a call starts there. Null without it.
   */
  sideServiceUserId: string | null
  /**
   * `app.twake.chat.common_settings`: the settings shared by the Twake apps
   * (D38); null when the homeserver has none.
   */
  commonSettings: CommonSettings | null
}

export interface CommonSettings {
  /** Where the user changes them, `{username}` in place; null without one. */
  applicationUrl: string | null
}

/** The theme chosen in the common settings, the same for every Twake app. */
export type SharedTheme = 'light' | 'dark' | 'auto'

/**
 * What Chat reads of the common settings: null where the user chose
 * nothing. The language as ToM keeps it (`fr`, `en-US`…).
 */
export interface SharedSettings {
  theme: SharedTheme | null
  language: string | null
}

/**
 * The page of the common settings for a user: `{username}` is the local
 * part of the Matrix id, as twake-on-matrix does. Http(s) only: the
 * well-known must not turn into a script link.
 */
export function commonSettingsUrlFor(
  settings: CommonSettings,
  userId: string
): string | null {
  const username = /^@([^:]+):/.exec(userId)?.[1]
  const url = settings.applicationUrl
  if (!url?.includes('{username}') || !username) return null
  try {
    const page = new URL(
      url.replaceAll('{username}', encodeURIComponent(username))
    )
    return page.protocol === 'https:' || page.protocol === 'http:'
      ? page.href
      : null
  } catch {
    return null
  }
}

/** What Meet is switched on for, as the well-known says. */
export interface MeetFeatures {
  recording: boolean
  subtitles: boolean
  transcription: boolean
}

export interface MeetService {
  baseUrl: string
  features: MeetFeatures
}
