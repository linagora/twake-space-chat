/** The bots an owner may have at once (D937). */
export const BOT_QUOTA = 5
/** The longest name an owner may give to a bot. */
export const BOT_NAME_MAX = 48
const SLUG_PATTERN = /^[a-z0-9-]{2,32}$/

/** A bot account of the user: `@bot.<owner localpart>.<slug>:<server>`. */
export interface BotAccount {
  userId: string
  name: string
}

/** A token and the device it belongs to, as the side service issues them. */
export interface BotCredentials {
  accessToken: string
  deviceId: string
}

export type BotError =
  | 'unsupported'
  | 'not_found'
  | 'slug_taken'
  | 'quota_reached'
  | 'rate_limited'
  | 'request_failed'
  | 'invalid'

/** What a call to the bot accounts gives: its data, or why it failed. */
export type BotOutcome<T extends object = object> =
  ({ ok: true } & T) | { ok: false; error: BotError }

/** The slug of a name: lower case, letters and digits, dashes between. */
export function botSlugFromName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 32)
    .replace(/-+$/, '')
}

export function isValidBotSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug)
}

export function isValidBotName(name: string): boolean {
  const { length } = name.trim()
  return length >= 1 && length <= BOT_NAME_MAX
}
