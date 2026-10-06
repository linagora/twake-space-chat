/** @jest-environment jsdom */
import { TwakeDrivePicker, driveUrlOf } from './TwakeDrivePicker'

describe('driveUrlOf', () => {
  it('finds the workplace of the user, whose stack serves Drive, B2C and B2B', () => {
    const template =
      'https://{workplaceFqdn.localpart}.dev.twake.lin-saas.com'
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
