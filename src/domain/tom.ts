/**
 * What the homeserver tells about the Twake services around it, in its
 * `/.well-known/matrix/client` (`t.server`, `m.identity_server`).
 */
export interface TomConfiguration {
  /** The ToM server: contacts, user info, invitations. */
  tomServerUrl: string
  tomServerName: string | null
  /** The identity server, when the homeserver names one. */
  identityServerUrl: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readUrl(value: unknown): string | null {
  if (!isRecord(value) || typeof value.base_url !== 'string') return null
  try {
    // Without trailing slash, so that paths are appended as they are
    return new URL(value.base_url).href.replace(/\/+$/, '')
  } catch {
    return null
  }
}

/** The ToM configuration of a well-known document, null when it has none. */
export function parseTomConfiguration(
  wellKnown: unknown
): TomConfiguration | null {
  if (!isRecord(wellKnown)) return null
  const tomServer = wellKnown['t.server']
  const tomServerUrl = readUrl(tomServer)
  if (tomServerUrl === null) return null
  const serverName =
    isRecord(tomServer) && typeof tomServer.server_name === 'string'
      ? tomServer.server_name
      : null
  return {
    tomServerUrl,
    tomServerName: serverName,
    identityServerUrl: readUrl(wellKnown['m.identity_server'])
  }
}
