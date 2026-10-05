// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { discoverTomConfiguration } from './discoverTomConfiguration'

describe('discoverTomConfiguration on a real Synapse', () => {
  it('reads t.server and the identity server from its well-known', async () => {
    expect(await discoverTomConfiguration('http://127.0.0.1:8008')).toEqual({
      tomServerUrl: 'http://127.0.0.1:3001',
      tomServerName: 'localhost',
      identityServerUrl: 'http://127.0.0.1:3001'
    })
  })

  it('finds no ToM when the homeserver does not answer', async () => {
    expect(await discoverTomConfiguration('http://127.0.0.1:9')).toBe(null)
  })
})
