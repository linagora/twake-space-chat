import { parseTomConfiguration } from './tom'

describe('parseTomConfiguration', () => {
  it('reads the ToM server and the identity server', () => {
    expect(
      parseTomConfiguration({
        'm.homeserver': { base_url: 'https://matrix.twake.app' },
        't.server': {
          base_url: 'https://tom.twake.app/',
          server_name: 'twake.app'
        },
        'm.identity_server': { base_url: 'https://tom.twake.app' }
      })
    ).toEqual({
      tomServerUrl: 'https://tom.twake.app',
      tomServerName: 'twake.app',
      identityServerUrl: 'https://tom.twake.app'
    })
  })

  it('has no identity server when the homeserver names none', () => {
    expect(
      parseTomConfiguration({ 't.server': { base_url: 'https://tom.t.app' } })
    ).toEqual({
      tomServerUrl: 'https://tom.t.app',
      tomServerName: null,
      identityServerUrl: null
    })
  })

  it('is null without a usable t.server, so Matrix works without ToM', () => {
    expect(parseTomConfiguration({ 'm.homeserver': {} })).toBe(null)
    expect(
      parseTomConfiguration({ 't.server': { base_url: 'not a url' } })
    ).toBe(null)
    expect(parseTomConfiguration('nope')).toBe(null)
  })
})
