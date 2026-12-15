import { type BotError } from '@/domain/botAccount'

/** The words that say why a bot action failed (D937). */
export function botErrorKey(error: BotError): string {
  switch (error) {
    case 'slug_taken':
      return 'bots.slugTaken'
    case 'quota_reached':
      return 'bots.quota'
    case 'identity_not_ready':
      return 'bots.identityNotReady'
    case 'rate_limited':
      return 'bots.rateLimited'
    default:
      return 'bots.failed'
  }
}
