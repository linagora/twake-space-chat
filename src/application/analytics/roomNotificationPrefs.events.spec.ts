import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// « Advanced settings » of a room (Clément, 2026-11-20): every user action is
// an event of the catalogue, documented in docs/analytics.md
const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

describe('the events of the advanced settings of a room', () => {
  const catalogue = read('events.ts')
  const docs = read('../../../docs/analytics.md')

  it.each([
    'room_notification_prefs_changed',
    'room_notification_prefs_failed'
  ])('%s is in the catalogue and documented', name => {
    expect(catalogue).toContain(`name: '${name}'`)
    expect(docs).toContain(`\`${name}\``)
  })

  it('documents the two switches the change carries', () => {
    const row =
      docs
        .split('\n')
        .find(line => line.includes('`room_notification_prefs_changed`')) ?? ''

    expect(row).toContain('`roomId`')
    expect(row).toContain('`followAllThreads`')
    expect(row).toContain('`badgeEveryMessage`')
  })

  // Lot D (Clément, 2026-11-20): the change also carries « Desktop
  // notifications » and « Mobile notifications »
  it('documents Desktop and Mobile in the change', () => {
    const row =
      docs
        .split('\n')
        .find(line => line.includes('`room_notification_prefs_changed`')) ?? ''

    expect(row).toContain('`desktop`')
    expect(row).toContain('`mobile`')
  })

  it('declares Desktop and Mobile as booleans of the change in the catalogue', () => {
    const entry =
      /name: 'room_notification_prefs_changed'[^}]*\}/.exec(catalogue)?.[0] ??
      ''

    expect(entry).toMatch(/\bdesktop: boolean\b/)
    expect(entry).toMatch(/\bmobile: boolean\b/)
  })
})
