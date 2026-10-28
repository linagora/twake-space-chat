import { discoverTwakeServices } from './discoverTwakeServices'

const wellKnown = { 't.server': { base_url: 'https://tom.twake.app' } }

describe('discoverTwakeServices', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('reads the well-known of the server name, as the spec serves it', async () => {
    const fetched = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(Response.json(wellKnown))

    const services = await discoverTwakeServices(
      'https://matrix.twake.app',
      '@alice:twake.app'
    )

    expect(services.tomServerUrl).toBe('https://tom.twake.app')
    expect((fetched.mock.calls[0]?.[0] as URL).href).toBe(
      'https://twake.app/.well-known/matrix/client'
    )
    expect(fetched).toHaveBeenCalledTimes(1)
  })

  it('reads the homeserver host when the server name names no Twake service', async () => {
    const fetched = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        Response.json({
          'm.homeserver': { base_url: 'https://matrix.twake.app' }
        })
      )
      .mockResolvedValueOnce(Response.json(wellKnown))

    const services = await discoverTwakeServices(
      'https://matrix.twake.app',
      '@alice:twake.app'
    )

    expect(services.tomServerUrl).toBe('https://tom.twake.app')
    expect(fetched).toHaveBeenCalledTimes(2)
  })

  it('reads the homeserver host when the server name serves none', async () => {
    const fetched = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json(wellKnown))

    const services = await discoverTwakeServices(
      'https://matrix.twake.app',
      '@alice:twake.app'
    )

    expect(services.tomServerUrl).toBe('https://tom.twake.app')
    expect((fetched.mock.calls[1]?.[0] as URL).href).toBe(
      'https://matrix.twake.app/.well-known/matrix/client'
    )
  })
})
