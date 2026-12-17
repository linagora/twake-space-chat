export const sso = {
  getIdToken: (): string | null => 'id',
  getEmail: (): string | null => 'alice@twake.app',
  getWorkplaceFqdn: (): string | null => 'alice.twake.app',
  startLoginSilently: (): Promise<void> => Promise.resolve()
}

export const TOKEN_EXCHANGE = {
  access_token: 'stack',
  refresh_token: 'r',
  client_id: 'c',
  client_secret: 's'
}

export const stackAnswer = (body: unknown): Promise<Partial<Response>> =>
  Promise.resolve({
    ok: true,
    status: 200,
    headers: new Headers({ 'Content-Type': 'application/json' }),
    json: () => Promise.resolve(body)
  })
