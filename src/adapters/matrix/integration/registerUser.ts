import { createHmac } from 'node:crypto'

const REGISTRATION_SECRET = 'e2e-registration-secret'

export async function registerUser(
  homeserverUrl: string,
  username: string,
  password: string
): Promise<void> {
  const registerUrl = `${homeserverUrl}/_synapse/admin/v1/register`
  const { nonce } = (await (await fetch(registerUrl)).json()) as {
    nonce: string
  }
  const mac = createHmac('sha1', REGISTRATION_SECRET)
    .update([nonce, username, password, 'notadmin'].join('\0'))
    .digest('hex')
  const response = await fetch(registerUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nonce, username, password, admin: false, mac })
  })
  if (!response.ok) {
    throw new Error(`Registration failed: ${await response.text()}`)
  }
}
