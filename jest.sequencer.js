import { relative } from 'node:path'

import Sequencer from '@jest/test-sequencer'

import slowSpecs from './jest.slow-specs.json' with { type: 'json' }

const DEFAULT_SECONDS = 1

export function balanceShards(paths, seconds, shardCount) {
  const secondsOf = path => seconds[path] ?? DEFAULT_SECONDS
  const shards = Array.from({ length: shardCount }, () => [])
  const loads = shards.map(() => 0)
  const longestFirst = [...paths].sort(
    (a, b) => secondsOf(b) - secondsOf(a) || (a < b ? -1 : 1)
  )
  for (const path of longestFirst) {
    const lightest = loads.indexOf(Math.min(...loads))
    shards[lightest].push(path)
    loads[lightest] += secondsOf(path)
  }
  return shards
}

export default class BalancedSequencer extends Sequencer {
  shard(tests, { shardIndex, shardCount }) {
    const pathOf = test => relative(test.context.config.rootDir, test.path)
    const shards = balanceShards(tests.map(pathOf), slowSpecs, shardCount)
    const mine = new Set(shards[shardIndex - 1])
    return tests.filter(test => mine.has(pathOf(test)))
  }
}
