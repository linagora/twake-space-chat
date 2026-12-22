import { MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'
import { DO_NOT_DISTURB_PROFILE_FIELD as FIELD } from '@/domain/extensions'

export async function readDoNotDisturb(
  client: MatrixClient,
  userId: string,
  known: boolean
): Promise<boolean> {
  try {
    const profile = await client.getExtendedProfile(userId)
    return profile[FIELD] === true
  } catch (error) {
    return isAnswer(error) ? false : known
  }
}

function isAnswer(error: unknown): boolean {
  return (
    error instanceof MatrixError &&
    (error.httpStatus === 404 || error.httpStatus === 403)
  )
}

export async function writeDoNotDisturb(
  client: MatrixClient,
  isOn: boolean
): Promise<void> {
  try {
    if (isOn) await client.setExtendedProfileProperty(FIELD, true)
    else await client.deleteExtendedProfileProperty(FIELD)
  } catch (error) {
    ignoreExpected(error, 'a server without MSC4133')
    // The moon is missing for the others; the presence still says away
  }
}
