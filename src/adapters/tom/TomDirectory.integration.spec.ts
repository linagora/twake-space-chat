// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { createClient } from 'matrix-js-sdk'

import { TomDirectory } from './TomDirectory'

const HOMESERVER = 'http://127.0.0.1:8008'
const TOM = 'http://127.0.0.1:3001'
const MAILS = 'http://127.0.0.1:8025'

async function makeDirectory(baseUrl = TOM): Promise<TomDirectory> {
  const login = await createClient({ baseUrl: HOMESERVER }).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: 'alice' },
    password: 'password'
  })
  // ToM takes the Matrix access token as a bearer token
  return new TomDirectory(baseUrl, () => `Bearer ${login.access_token}`)
}

describe('TomDirectory on a real ToM server', () => {
  it('finds a person of the LDAP directory who has an account', async () => {
    const contacts = await (await makeDirectory()).fetchContacts('bob')

    expect(
      contacts.find(contact => contact.userId === '@bob:localhost')
    ).toMatchObject({ firstName: 'Bob', lastName: 'Durand' })
    // ToM matches @bot_bob, the assistant of bob, too: left out (DECISION.md D79)
    expect(contacts.some(contact => contact.userId.startsWith('@bot_'))).toBe(
      false
    )
  })

  it('finds nobody for a name nobody has', async () => {
    expect(await (await makeDirectory()).fetchContacts('zzzzzz')).toEqual([])
  })

  it('reads a person from the directory, with their e-mail address', async () => {
    const contact = await (
      await makeDirectory()
    ).fetchContact('@alice:localhost')

    expect(contact).toMatchObject({
      userId: '@alice:localhost',
      firstName: 'Alice',
      lastName: 'Martin'
    })
    expect(contact?.emails).toContain('alice@twake.test')
  })

  it('sends an invitation by e-mail, which the mail server receives', async () => {
    const address = `friend${String(Date.now())}@example.com`

    const result = await (
      await makeDirectory()
    ).saveInvitation(address, 'email')
    await new Promise(resolve => setTimeout(resolve, 1500))
    const mails = (await (await fetch(`${MAILS}/api/v1/messages`)).json()) as {
      messages: { To: { Address: string }[]; Subject: string }[]
    }

    expect(result).toEqual({ ok: true })
    expect(
      mails.messages.some(mail => mail.To.some(to => to.Address === address))
    ).toBe(true)
  })

  it('gives nothing, and does not throw, when ToM does not answer', async () => {
    const directory = await makeDirectory('http://127.0.0.1:9')

    expect(await directory.fetchContacts('bob')).toEqual([])
    expect(await directory.fetchContact('@alice:localhost')).toBe(null)
    expect(await directory.saveInvitation('a@b.co', 'email')).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})
