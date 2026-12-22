import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export interface BobInTheApp {
  deviceId: string
  read: () => readonly string[]
  undecryptable: () => number
  say: (text: string) => void
  stop: () => void
}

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
