import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export interface BobInACall {
  tiles: () => number
  recording: () => boolean
  hands: () => readonly string[]
  stop: () => void
}

export function bobJoinsTheCall(
  baseUrl: string,
  roomId: string,
  user = 'bob'
): Promise<BobInACall> {
  const bob = spawn(
    process.execPath,
    [
      fileURLToPath(new URL('bob-in-a-call.mjs', import.meta.url)),
      baseUrl,
      roomId,
      user
    ],
    {
      stdio: ['ignore', 'pipe', 'inherit'],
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
