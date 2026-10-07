/** @jest-environment jsdom */
import { TwakeDrivePicker, driveUrlOf } from './TwakeDrivePicker'

describe('driveUrlOf', () => {
  it('finds the workplace of the user, whose stack serves Drive, B2C and B2B', () => {
    const template = 'https://{workplaceFqdn.localpart}.dev.twake.lin-saas.com'
    expect(
      driveUrlOf(template, {
        email: 'khaled@twake.app',
        workplaceFqdn: 'khaled.dev.twake.lin-saas.com'
      })
    ).toBe('https://khaled.dev.twake.lin-saas.com')
    expect(
      driveUrlOf(template, {
        email: 'khaled@linagora.com',
        workplaceFqdn: 'khaledtwakespaceibbc4a.dev.twake.lin-saas.com'
      })
    ).toBe('https://khaledtwakespaceibbc4a.dev.twake.lin-saas.com')
    expect(
      driveUrlOf(
        'https://{workplaceFqdn.localpart}-drive.{workplaceFqdn.domain}',
        {
          email: 'a@b',
          workplaceFqdn: 'alice.twake.app'
        }
      )
    ).toBe('https://alice-drive.twake.app')
  })

  it('takes the part of the e-mail before « @ » for {localpart}', () => {
    expect(
      driveUrlOf('https://{localpart}-drive.twake.app', {
        email: 'alice@twake.app',
        workplaceFqdn: null
      })
    ).toBe('https://alice-drive.twake.app')
  })
})

describe('TwakeDrivePicker', () => {
  it('is signed in only with an ID token of the SSO', async () => {
    const startLogin = jest.fn(() => Promise.resolve())
    let idToken: string | null = null
    const picker = new TwakeDrivePicker(
      'https://{localpart}-drive.twake.app',
      {
        getIdToken: () => idToken,
        getEmail: () => null,
        getWorkplaceFqdn: () => null,
        startLogin
      },
      'alice'
    )
    expect(picker.isSignedIn()).toBe(false)
    await picker.signIn()
    expect(startLogin).toHaveBeenCalled()
    idToken = 'id'
    expect(picker.isSignedIn()).toBe(true)
  })

  it('refuses to pick before the sign-in', async () => {
    const picker = new TwakeDrivePicker(
      'https://{localpart}-drive.twake.app',
      {
        getIdToken: () => null,
        getEmail: () => null,
        getWorkplaceFqdn: () => null,
        startLogin: () => Promise.resolve()
      },
      'alice'
    )
    await expect(
      picker.pick(document.createElement('div'), {
        attachLabel: 'Attach',
        theme: 'light',
        maxFileSize: 1
      })
    ).rejects.toThrow('not_signed_in')
  })
})

describe('TwakeDrivePicker.pick', () => {
  it('exchanges the ID token once, creates the intent with the token of the stack and downloads the files', async () => {
    const calls: { url: string }[] = []
    const realFetch = global.fetch
    // Only what the SDK and the picker read of a response
    global.fetch = jest.fn((input: string | URL) => {
      const url = input.toString()
      calls.push({ url })
      const json = (body: unknown): Promise<Partial<Response>> =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(body)
        })
      if (url.endsWith('/auth/token_exchange'))
        return json({
          access_token: 'stack',
          refresh_token: 'r',
          client_id: 'c',
          client_secret: 's'
        })
      if (url.endsWith('/intents'))
        return json({
          data: {
            id: 'i',
            type: 'io.cozy.intents',
            attributes: { services: [{ slug: 'drive', href: 'https://d' }] }
          }
        })
      return Promise.resolve({
        ok: true,
        status: 200,
        blob: () => Promise.resolve(new Blob(['pdf']))
      })
    }) as never
    const picker = new TwakeDrivePicker(
      'https://{workplaceFqdn}',
      {
        getIdToken: () => 'id',
        getEmail: () => 'alice@twake.app',
        getWorkplaceFqdn: () => 'alice.twake.app',
        startLogin: () => Promise.resolve()
      },
      'alice'
    )
    const intents = await import('cozy-interapp')
    const create = jest
      .spyOn(intents.default.prototype, 'create')

      .mockImplementation(() => {
        const started = Object.assign(
          Promise.resolve([
            {
              name: 'a.pdf',
              mimeType: 'application/pdf',
              downloadLink: 'https://alice.twake.app/files/downloads/x'
            }
          ]),
          { stop: () => undefined }
        )
        return Object.assign(Promise.resolve(), { start: () => started })
      })
    try {
      const options = {
        attachLabel: 'Attach',
        theme: 'light' as const,
        maxFileSize: 1
      }
      const files = await picker.pick(document.createElement('div'), options)
      await picker.pick(document.createElement('div'), options)
      expect(files?.map(f => [f.name, f.type])).toEqual([
        ['a.pdf', 'application/pdf']
      ])
      expect(
        calls.filter(c => c.url.endsWith('/auth/token_exchange'))
      ).toHaveLength(1)
      expect(calls[0]?.url).toBe('https://alice.twake.app/auth/token_exchange')
      expect(create).toHaveBeenCalledWith(
        'PICK',
        'io.cozy.files',
        expect.objectContaining({ sharingLink: null, multiple: true }),
        ['GET']
      )
    } finally {
      global.fetch = realFetch
      create.mockRestore()
    }
  })
})
