import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

/** What Bob sees of the call, as he last said it. */
export interface BobInACall {
  tiles: () => number
  /** The call server says the call is recorded (the badge is shown). */
  recording: () => boolean
  /** The names on the tiles with a raised hand. */
  hands: () => readonly string[]
  stop: () => void
}

/**
 * Bob, in a process of his own (tests/bob-in-a-call.mjs): the e2e browser has
 * one tab and no fake microphone. Resolves once Bob is in the call. `user`
 * is the account of the process: a second one as `bob` is a second device.
 */
export function bobJoinsTheCall(
  baseUrl: string,
  roomId: string,
  user = 'bob',
  /** How Bob starts the call when he is the first: the default of the room otherwise. */
  encryption: 'encrypted' | 'clear' | '' = ''
): Promise<BobInACall> {
  const bob = spawn(
    process.execPath,
    [
      fileURLToPath(new URL('bob-in-a-call.mjs', import.meta.url)),
      baseUrl,
      roomId,
      user,
      encryption
    ],
    {
      stdio: ['ignore', 'pipe', 'inherit'],
      // Not the environment of the e2e worker: with it, Bob's browser never
      // got past the sign-in (seen; run from a shell, the same script joins)
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }
    }
  )
  let tiles = 0
  let recording = false
  let hands: readonly string[] = []
  return new Promise((resolve, reject) => {
    createInterface({ input: bob.stdout }).on('line', line => {
      if (line === 'JOINED') {
        resolve({
          tiles: () => tiles,
          recording: () => recording,
          hands: () => hands,
          stop: () => {
            bob.kill('SIGTERM')
          }
        })
      } else if (line.startsWith('TILES ')) {
        tiles = Number(line.slice('TILES '.length))
      } else if (line.startsWith('RECORDING ')) {
        recording = line === 'RECORDING on'
      } else if (line.startsWith('HAND ')) {
        const names = line.slice('HAND '.length)
        hands = names === 'off' ? [] : names.split('|')
      } else if (line.startsWith('FAILED')) {
        reject(new Error(`Bob: ${line}`))
      }
    })
    bob.on('exit', code => {
      reject(new Error(`Bob left with code ${String(code)}`))
    })
  })
}
