import { composerArm } from './composerArm'

/*
 * The composer A/B test (need of Clément, 2026-12-16): each account gets one
 * arm, Modern or Compact, drawn 50/50 from its user id, stable, nothing stored.
 */

const ids = (count: number): string[] =>
  Array.from({ length: count }, (_, n) => `@user${String(n)}:twake.app`)

describe('the composer arm of an account', () => {
  it('is the same for one user id, every time', () => {
    for (const id of ids(50)) expect(composerArm(id)).toBe(composerArm(id))
  })

  it('is Modern or Compact, nothing else', () => {
    for (const id of ids(200))
      expect(['new', 'compact']).toContain(composerArm(id))
  })

  it('splits about half and half over a few hundred accounts', () => {
    const arms = ids(600).map(composerArm)
    const compact = arms.filter(arm => arm === 'compact').length / arms.length

    expect(compact).toBeGreaterThan(0.4)
    expect(compact).toBeLessThan(0.6)
  })

  it('splits as well over ids of another shape, other servers', () => {
    const other = Array.from(
      { length: 600 },
      (_, n) => `@${n.toString(36)}-person:server${String(n % 7)}.example`
    )
    const compact =
      other.filter(id => composerArm(id) === 'compact').length / other.length

    expect(compact).toBeGreaterThan(0.4)
    expect(compact).toBeLessThan(0.6)
  })
})
