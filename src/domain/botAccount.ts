export const BOT_QUOTA = 5
export const BOT_NAME_MAX = 48
const SLUG_PATTERN = /^[a-z0-9-]{2,32}$/

export interface BotAccount {
  userId: string
  name: string
  status?: 'suspended'
  suspendedReason?: BotSuspendedReason
}

export type BotSuspendedReason =
  'identity_changed' | 'backup_changed' | 'unknown_device'

const SUSPENDED_REASONS: readonly string[] = [
  'identity_changed',
  'backup_changed',
  'unknown_device'
]

export const isBotSuspendedReason = (
  value: unknown
): value is BotSuspendedReason =>
  typeof value === 'string' && SUSPENDED_REASONS.includes(value)

export const isBotSuspended = (bot: BotAccount): boolean =>
  bot.status === 'suspended'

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

export type BotOutcome<T extends object = object> =
  ({ ok: true } & T) | { ok: false; error: BotError }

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

export const BOT_SLUG_ATTEMPTS = 10

export function botSlugOf(name: string): string {
  const slug = botSlugFromName(name)
  return isValidBotSlug(slug) ? slug : 'bot'
}

export function botSlugAttempt(slug: string, attempt: number): string {
  if (attempt === 1) return slug
  const suffix = `-${String(attempt)}`
  return slug.slice(0, 32 - suffix.length).replace(/-+$/, '') + suffix
}
