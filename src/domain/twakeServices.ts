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
  /** `app.twake.chat`. */
  invitationsEnabled: boolean
  /** The user may change their Matrix profile (name, avatar) from the app. */
  profileUpdatesAllowed: boolean
  supportContact: string | null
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

export function parseSharedTheme(value: unknown): SharedTheme | null {
  return value === 'light' || value === 'dark' || value === 'auto'
    ? value
    : null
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readMeet(value: unknown): MeetService | null {
  const baseUrl = readBaseUrl(value)
  if (!isRecord(value) || !baseUrl) return null
  const features = isRecord(value.features) ? value.features : {}
  return {
    baseUrl,
    features: {
      recording: features.recording === true,
      subtitles: features.subtitles === true,
      transcription: features.transcription === true
    }
  }
}

function toUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    // Without trailing slash, so that paths are appended as they are
    return new URL(value).href.replace(/\/+$/, '')
  } catch {
    return null
  }
}

function readBaseUrl(value: unknown): string | null {
  return isRecord(value) ? toUrl(value.base_url) : null
}

function readCommonSettings(value: unknown): CommonSettings | null {
  if (!isRecord(value) || value.enabled !== true) return null
  const url = value.application_url
  return { applicationUrl: typeof url === 'string' && url ? url : null }
}

function readFederatedUrls(value: unknown): string[] {
  const urls: unknown = isRecord(value) ? value.base_urls : undefined
  return Array.isArray(urls)
    ? urls.map(toUrl).filter((url): url is string => url !== null)
    : []
}

function readLiveKitUrl(value: unknown): string | null {
  if (!Array.isArray(value)) return null
  for (const focus of value) {
    if (isRecord(focus) && focus.type === 'livekit') {
      // The token service (MSC4195): `livekit_service_url` in the spec,
      // `livekit_base_url` in the well-known of Twake (D12)
      const url = toUrl(focus.livekit_service_url ?? focus.livekit_base_url)
      if (url) return url
    }
  }
  return null
}

/**
 * The Twake services of a well-known document. Every part is optional: a
 * homeserver without ToM is a valid Matrix homeserver (twake-on-matrix does
 * the same), and a document that is not an object gives no service at all.
 */
export function parseTwakeServices(wellKnown: unknown): TwakeServices {
  const doc = isRecord(wellKnown) ? wellKnown : {}
  const tomServer = doc['t.server']
  const app = isRecord(doc['app.twake.chat']) ? doc['app.twake.chat'] : {}
  const serverName: unknown = isRecord(tomServer)
    ? tomServer.server_name
    : undefined
  const supportContact: unknown = app.support_contact
  return {
    tomServerUrl: readBaseUrl(tomServer),
    tomServerName: typeof serverName === 'string' ? serverName : null,
    identityServerUrl: readBaseUrl(doc['m.identity_server']),
    federatedIdentityServiceUrls: readFederatedUrls(
      doc['m.federated_identity_services']
    ),
    liveKitUrl: readLiveKitUrl(doc['org.matrix.msc4143.rtc_foci']),
    meet: readMeet(app.meet),
    invitationsEnabled: app.enable_invitations === true,
    // Allowed unless the homeserver says no
    profileUpdatesAllowed: app.matrix_profile_updates_allowed !== false,
    supportContact: typeof supportContact === 'string' ? supportContact : null,
    commonSettings: readCommonSettings(app.common_settings)
  }
}
