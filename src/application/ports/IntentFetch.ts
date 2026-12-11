/**
 * The requests of cozy-interapp (`GET intents/:id` and the like) to the stack
 * of the workplace, made with its token. Chat serves an intent of Twake Mail
 * on its page `/intents`, which reads the intent with it.
 */
export type IntentFetch = (
  method: string,
  path: string,
  body?: unknown
) => Promise<unknown>
