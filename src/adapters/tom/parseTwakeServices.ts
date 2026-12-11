import {
  WELL_KNOWN_CHAT,
  WELL_KNOWN_FEDERATED_IDENTITY,
  WELL_KNOWN_RTC_FOCI,
  WELL_KNOWN_TOM
} from '@/domain/extensions'
import { isRecord } from '@/domain/json'
import { parseMatrixUserId } from '@/domain/roomManagement'
import { isServiceUrl } from '@/domain/serviceUrl'
import {
  type CommonSettings,
  type MeetService,
  type SharedTheme,
  type TwakeServices
} from '@/domain/twakeServices'

export function parseSharedTheme(value: unknown): SharedTheme | null {
  return value === 'light' || value === 'dark' || value === 'auto'
    ? value
    : null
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
  // The access token goes to these services: https only (D210)
  if (typeof value !== 'string' || !isServiceUrl(value)) return null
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

/** `side_service.user_id`: a valid Matrix id, else null. */
function readSideServiceUserId(sideService: unknown): string | null {
  const id = isRecord(sideService) ? sideService.user_id : undefined
  return typeof id === 'string' ? parseMatrixUserId(id) : null
}

/**
 * The Twake services of a well-known document. Every part is optional: a
 * homeserver without ToM is a valid Matrix homeserver (twake-on-matrix does
 * the same), and a document that is not an object gives no service at all.
 */
export function parseTwakeServices(wellKnown: unknown): TwakeServices {
  const doc = isRecord(wellKnown) ? wellKnown : {}
  // `t.server` is not namespaced (`m.` is reserved): read after the new key
  const tomServer = doc[WELL_KNOWN_TOM] ?? doc['t.server']
  const app = isRecord(doc[WELL_KNOWN_CHAT]) ? doc[WELL_KNOWN_CHAT] : {}
  const serverName: unknown = isRecord(tomServer)
    ? tomServer.server_name
    : undefined
  const supportContact: unknown = app.support_contact
  return {
    tomServerUrl: readBaseUrl(tomServer),
    tomServerName: typeof serverName === 'string' ? serverName : null,
    identityServerUrl: readBaseUrl(doc['m.identity_server']),
    federatedIdentityServiceUrls: readFederatedUrls(
      doc[WELL_KNOWN_FEDERATED_IDENTITY] ?? doc['m.federated_identity_services']
    ),
    liveKitUrl: readLiveKitUrl(doc[WELL_KNOWN_RTC_FOCI]),
    meet: readMeet(app.meet),
    // The former key until every environment publishes the new one (D405)
    sideServiceUrl:
      readBaseUrl(app.side_service) ?? readBaseUrl(app.assistants),
    invitationsEnabled: app.enable_invitations === true,
    // Allowed unless the homeserver says no
    profileUpdatesAllowed: app.matrix_profile_updates_allowed !== false,
    bansEnabled: app.enable_bans === true,
    quietHoursEnabled: app.quiet_hours === true,
    scribePlans: app.scribe_plans === true,
    supportContact: typeof supportContact === 'string' ? supportContact : null,
    suggestionsUserId:
      typeof app.suggestions_user_id === 'string'
        ? parseMatrixUserId(app.suggestions_user_id)
        : null,
    // Independent of base_url: only the account to invite when a call starts
    sideServiceUserId: readSideServiceUserId(app.side_service),
    commonSettings: readCommonSettings(app.common_settings)
  }
}
