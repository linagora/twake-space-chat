import { isServiceUrl } from './serviceUrl'

describe('isServiceUrl', () => {
  it.each([
    'https://tom.twake.app',
    'https://{workplaceFqdn.localpart}.dev.twake.lin-saas.com',
    'http://localhost:3001',
    'http://127.0.0.1:3001/'
  ])('accepts %s', url => {
    expect(isServiceUrl(url)).toBe(true)
  })

  it.each([
    'http://tom.example.com',
    'http://localhost.evil.com',
    'http://localhost:80@evil.com',
    'http://127.0.0.1.evil.com',
    'ws://localhost',
    'javascript:alert(1)',
    'tom.twake.app',
    ''
  ])('rejects %s', url => {
    expect(isServiceUrl(url)).toBe(false)
  })
})
