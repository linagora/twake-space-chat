/** @jest-environment jsdom */
import { TwakeDrivePicker, driveUrlOf } from './TwakeDrivePicker'

describe('driveUrlOf', () => {
  it('puts the part of the e-mail before « @ » in the template', () => {
    expect(
      driveUrlOf('https://{localpart}-drive.twake.app', 'alice@twake.app')
    ).toBe('https://alice-drive.twake.app')
  })
})

describe('TwakeDrivePicker', () => {
  it('is signed in only with an ID token of the SSO', async () => {
    const startLogin = jest.fn(() => Promise.resolve())
    let idToken: string | null = null
    const picker = new TwakeDrivePicker(
      'https://{localpart}-drive.twake.app',
      { getIdToken: () => idToken, getEmail: () => null, startLogin },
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
