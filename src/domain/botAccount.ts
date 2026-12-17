/** The bots an owner may have at once (D946). */
export const BOT_QUOTA = 5
/** The longest name an owner may give to a bot. */
export const BOT_NAME_MAX = 48
const SLUG_PATTERN = /^[a-z0-9-]{2,32}$/

/** A bot account of the user: `@bot.<owner localpart>.<slug>:<server>`. */
export interface BotAccount {
  userId: string
  name: string
  /** Only a bot the side service suspended carries it. */
  status?: 'suspended'
  /** Why, when the side service said and the reason is a known one. */
  suspendedReason?: BotSuspendedReason
}

/** What made the side service suspend a bot: a change it did not make. */
export type BotSuspendedReason =
  'identity_changed' | 'backup_changed' | 'unknown_device'

const SUSPENDED_REASONS: readonly string[] = [
  'identity_changed',
  'backup_changed',
  'unknown_device'
]

/** A reason of the side service that this client knows how to say. */
export const isBotSuspendedReason = (
  value: unknown
): value is BotSuspendedReason =>
  typeof value === 'string' && SUSPENDED_REASONS.includes(value)

/** The side service suspended this bot, whatever the reason (D946). */
export const isBotSuspended = (bot: BotAccount): boolean =>
  bot.status === 'suspended'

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
  /** No session of the Twake SSO: the owner has to sign in (D946). */
  | 'signin_required'
  | 'request_failed'
  /** The encryption of the bot is not set up yet (409 on its token). */
  | 'identity_not_ready'
  | 'invalid'
  /** Chat already holds its most accounts: the bot could not be supervised. */
  | 'no_account_slot'
  /** The side service suspended the bot: it asked for a token it may not have. */
  | 'suspended'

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

/** The most calls made to find a free identifier for one name. */
export const BOT_SLUG_ATTEMPTS = 10

/** The identifier of a name; « bot » when the name leaves fewer than 2 characters. */
export function botSlugOf(name: string): string {
  const slug = botSlugFromName(name)
  return isValidBotSlug(slug) ? slug : 'bot'
}

/** The slug of try `attempt` (1, 2, 3…): the slug, then `-2`, `-3`, within 32 characters. */
export function botSlugAttempt(slug: string, attempt: number): string {
  if (attempt === 1) return slug
  const suffix = `-${String(attempt)}`
  return slug.slice(0, 32 - suffix.length).replace(/-+$/, '') + suffix
}
