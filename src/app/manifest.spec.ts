import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Chat is the service of the intent SHARE on `io.cozy.mails` that Twake Mail
// starts (contract C4): the stack only sends it to an app that declares it.
describe('manifest/manifest.webapp', () => {
  const manifest = JSON.parse(
    readFileSync(join(__dirname, '../../manifest/manifest.webapp'), 'utf8')
  ) as { intents?: unknown; slug: string }

  it('declares the intent SHARE of e-mails, served at /intents', () => {
    expect(manifest.intents).toEqual([
      { action: 'SHARE', type: ['io.cozy.mails'], href: '/intents' }
    ])
  })

  it('keeps its slug, which the intents are routed by', () => {
    expect(manifest.slug).toBe('chatng')
  })
})
