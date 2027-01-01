import { expected } from '@/domain/expected'

export async function probeServer(homeserverUrl: string): Promise<boolean> {
  return await fetch(`${homeserverUrl}/_matrix/client/versions`, {
    signal: AbortSignal.timeout(5000)
  })
    .then(response => response.ok)
    .catch(expected('no answer is the answer, the worker is cut off', false))
}
