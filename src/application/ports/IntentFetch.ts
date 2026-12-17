export type IntentFetch = (
  method: string,
  path: string,
  body?: unknown
) => Promise<unknown>
