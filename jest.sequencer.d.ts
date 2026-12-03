import type Sequencer from '@jest/test-sequencer'

export function balanceShards(
  paths: readonly string[],
  seconds: Readonly<Record<string, number>>,
  shardCount: number
): string[][]

declare class BalancedSequencer extends Sequencer {}

export { BalancedSequencer as default }
