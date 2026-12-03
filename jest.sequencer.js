import { relative } from 'node:path'

import Sequencer from '@jest/test-sequencer'

import slowSpecs from './jest.slow-specs.json' with { type: 'json' }

// The files out of jest.slow-specs.json take 0.9 s each on average in the CI
const DEFAULT_SECONDS = 1

/**
 * Spreads the spec files over the shards, the longest first, each to the shard
 * with the least to do. The order is fixed: each runner computes it alone.
 */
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

/** `jest --shard` hashes the paths, which piled the slow files in one shard. */
export default class BalancedSequencer extends Sequencer {
  shard(tests, { shardIndex, shardCount }) {
    const pathOf = test => relative(test.context.config.rootDir, test.path)
    const shards = balanceShards(tests.map(pathOf), slowSpecs, shardCount)
    const mine = new Set(shards[shardIndex - 1])
    return tests.filter(test => mine.has(pathOf(test)))
  }
}
