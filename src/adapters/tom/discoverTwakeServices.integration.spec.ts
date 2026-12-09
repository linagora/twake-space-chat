// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { discoverTwakeServices } from './discoverTwakeServices'

describe('discoverTwakeServices on a real Synapse', () => {
  it('reads the Twake services from its well-known', async () => {
    expect(await discoverTwakeServices('http://127.0.0.1:8008')).toEqual({
      tomServerUrl: 'http://127.0.0.1:3001',
      tomServerName: 'localhost',
      identityServerUrl: 'http://127.0.0.1:3001',
      federatedIdentityServiceUrls: ['http://127.0.0.1:3002'],
      liveKitUrl: 'http://127.0.0.1:3001/_twake/v1/video_call',
      meet: {
        baseUrl: 'http://127.0.0.1:8071',
        features: { recording: true, subtitles: true, transcription: true }
      },
      sideServiceUrl: 'http://127.0.0.1:3003',
      invitationsEnabled: true,
      profileUpdatesAllowed: false,
      bansEnabled: false,
      quietHoursEnabled: false,
      scribePlans: false,
      supportContact: '@support:localhost',
      suggestionsUserId: null,
      commonSettings: null
    })
  })

  it('finds no service when the homeserver does not answer', async () => {
    expect(
      (await discoverTwakeServices('http://127.0.0.1:9')).tomServerUrl
    ).toBe(null)
  })
})
