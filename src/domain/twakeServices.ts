export interface TwakeServices {
  tomServerUrl: string | null
  tomServerName: string | null
  identityServerUrl: string | null
  federatedIdentityServiceUrls: string[]
  liveKitUrl: string | null
  meet: MeetService | null
  sideServiceUrl: string | null
  invitationsEnabled: boolean
  profileUpdatesAllowed: boolean
  bansEnabled: boolean
  quietHoursEnabled: boolean
  scribePlans: boolean
  supportContact: string | null
  suggestionsUserId: string | null
  sideServiceUserId: string | null
  commonSettings: CommonSettings | null
}

export interface CommonSettings {
  applicationUrl: string | null
}

export type SharedTheme = 'light' | 'dark' | 'auto'

export interface SharedSettings {
  theme: SharedTheme | null
  language: string | null
}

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

export interface MeetFeatures {
  recording: boolean
  subtitles: boolean
  transcription: boolean
}

export interface MeetService {
  baseUrl: string
  features: MeetFeatures
}
