// Helpers of the specs of the adapters that open a session on the stack of
// the workplace: nothing in production imports them.

/** The SSO of a user signed in, whose workplace is alice.twake.app. */
export const sso = {
  getIdToken: (): string | null => 'id',
  getEmail: (): string | null => 'alice@twake.app',
  getWorkplaceFqdn: (): string | null => 'alice.twake.app',
  startLoginInPopup: (): Promise<void> => Promise.resolve(),
  startLoginSilently: (): Promise<void> => Promise.resolve()
}

/** What the stack answers to the exchange of the ID token. */
export const TOKEN_EXCHANGE = {
  access_token: 'stack',
  refresh_token: 'r',
  client_id: 'c',
  client_secret: 's'
}

/** Only what the SDK reads of a response. */
export const stackAnswer = (body: unknown): Promise<Partial<Response>> =>
  Promise.resolve({
    ok: true,
    status: 200,
    headers: new Headers({ 'Content-Type': 'application/json' }),
    json: () => Promise.resolve(body)
  })
