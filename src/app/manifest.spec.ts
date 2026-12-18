import { readFileSync } from 'node:fs'
import { join } from 'node:path'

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
