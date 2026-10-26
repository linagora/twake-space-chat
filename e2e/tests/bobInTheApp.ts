import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

/** What Bob's app shows him, as he last said it. */
export interface BobInTheApp {
  /** His device: a new one at each call. */
  deviceId: string
  /** The texts of the messages shown, in the order they appeared. */
  read: () => readonly string[]
  /** How many messages show « Unable to decrypt ». */
  undecryptable: () => number
  /** Writes in the composer of his room. */
  say: (text: string) => void
  stop: () => void
}

/**
 * Bob, in the app, in a process of his own (tests/bob-in-the-app.mjs): the
 * e2e browser is alice's. Resolves once his room shows. A new device of bob
 * at each call.
 */
export function bobInTheApp(
  baseUrl: string,
  roomId: string,
  user = 'bob'
): Promise<BobInTheApp> {
  const bob = spawn(
    process.execPath,
    [
      fileURLToPath(new URL('bob-in-the-app.mjs', import.meta.url)),
      baseUrl,
      roomId,
      user
    ],
    {
      stdio: ['pipe', 'pipe', 'inherit'],
      // As for bob-in-a-call.mjs: not the environment of the e2e worker
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }
    }
  )
  const read: string[] = []
  let undecryptable = 0
  return new Promise((resolve, reject) => {
    createInterface({ input: bob.stdout }).on('line', line => {
      if (line.startsWith('OPEN ')) {
        resolve({
          deviceId: line.slice('OPEN '.length),
          read: () => read,
          undecryptable: () => undecryptable,
          say: text => bob.stdin.write(`SAY ${text}\n`),
          stop: () => {
            bob.kill('SIGTERM')
          }
        })
      } else if (line.startsWith('READ ')) {
        read.push(JSON.parse(line.slice('READ '.length)) as string)
      } else if (line.startsWith('UNDECRYPTABLE ')) {
        undecryptable = Number(line.slice('UNDECRYPTABLE '.length))
      } else if (line.startsWith('FAILED')) {
        reject(new Error(`Bob: ${line}`))
      }
    })
    bob.on('exit', code => {
      reject(new Error(`Bob left with code ${String(code)}`))
    })
  })
}
