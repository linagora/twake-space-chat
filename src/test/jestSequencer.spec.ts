import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import Sequencer, { balanceShards } from '../../jest.sequencer.js'

const ROOT = resolve(__dirname, '../..')
const spec = (i: number): string => `src/a/spec${String(i)}.spec.ts`
const specs = (n: number): string[] =>
  Array.from({ length: n }, (_, i) => spec(i))
const load = (shard: string[], seconds: Record<string, number>): number =>
  shard.reduce((sum, p) => sum + (seconds[p] ?? 0), 0)

describe('balanceShards', () => {
  it('puts every path in exactly one shard', () => {
    const paths = specs(37)
    const shards = balanceShards(paths, { [spec(3)]: 90 }, 8)
    expect(shards).toHaveLength(8)
    expect(shards.flat().sort()).toEqual([...paths].sort())
  })

  it('loses nothing with more shards than files', () => {
    const paths = specs(3)
    const shards = balanceShards(paths, {}, 8)
    expect(shards).toHaveLength(8)
    expect(shards.flat().sort()).toEqual([...paths].sort())
  })

  it('returns empty shards for an empty input', () => {
    expect(balanceShards([], {}, 4)).toEqual([[], [], [], []])
  })

  it('gives a shard to a spec file with no known duration', () => {
    const paths = ['src/known.spec.ts', 'src/unknown.spec.ts']
    const shards = balanceShards(paths, { 'src/known.spec.ts': 100 }, 2)
    expect(shards.flat()).toContain('src/unknown.spec.ts')
  })

  it('never puts two very slow files in the same shard', () => {
    const paths = specs(20)
    const seconds = { [spec(0)]: 300, [spec(1)]: 280 }
    const shards = balanceShards(paths, seconds, 2)
    const holding = shards.filter(s => s.includes(spec(0)))
    expect(holding[0]).not.toContain(spec(1))
  })

  it('keeps the heaviest shard at the ideal when slow files are equal', () => {
    const paths = specs(30)
    const seconds = Object.fromEntries(paths.slice(0, 8).map(p => [p, 60]))
    const shards = balanceShards(paths, seconds, 4)
    // 8 files of 60 s over 4 shards: 120 s each
    expect(Math.max(...shards.map(s => load(s, seconds)))).toBe(120)
  })

  it('gives the same shards whatever the order of the input', () => {
    const paths = specs(40)
    const seconds = { [spec(5)]: 70, [spec(9)]: 50, [spec(20)]: 50 }
    const reversed = [...paths].reverse()
    const shuffled = [...paths].sort(
      (a, b) => a.length - b.length || b.localeCompare(a)
    )
    const norm = (shards: string[][]): string[][] =>
      shards.map(s => [...s].sort())
    const expected = norm(balanceShards(paths, seconds, 8))
    expect(norm(balanceShards(reversed, seconds, 8))).toEqual(expected)
    expect(norm(balanceShards(shuffled, seconds, 8))).toEqual(expected)
  })

  it('ignores a duration for a path that no longer exists', () => {
    const paths = specs(10)
    const shards = balanceShards(paths, { 'src/gone.spec.ts': 500 }, 3)
    expect(shards.flat().sort()).toEqual([...paths].sort())
    expect(shards.flat()).not.toContain('src/gone.spec.ts')
  })
})

describe('the sequencer', () => {
  it('shards the tests so that every one runs once over all shards', async () => {
    const tests = specs(25).map(p => ({
      path: resolve(ROOT, p),
      context: { config: { rootDir: ROOT } }
    }))
    const sequencer = new Sequencer({} as never)
    const count = 8
    const seen: string[] = []
    for (let shardIndex = 1; shardIndex <= count; shardIndex++) {
      const part = await sequencer.shard(tests as never, {
        shardIndex,
        shardCount: count
      })
      seen.push(...part.map(t => t.path))
    }
    expect(seen.sort()).toEqual(tests.map(t => t.path).sort())
  })
})

describe('jest.slow-specs.json', () => {
  it('lists existing spec files only', () => {
    const slow = JSON.parse(
      readFileSync(resolve(ROOT, 'jest.slow-specs.json'), 'utf8')
    ) as Record<string, number>
    const missing = Object.keys(slow).filter(p => !existsSync(resolve(ROOT, p)))
    expect(missing).toEqual([])
  })
})
