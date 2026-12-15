import { type MatrixClient } from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'
import { DO_NOT_DISTURB_PROFILE_FIELD as FIELD } from '@/domain/extensions'

/** True only for a field that is `true`; any error (404, no MSC4133) is false. */
export async function readDoNotDisturb(
  client: MatrixClient,
  userId: string
): Promise<boolean> {
  try {
    return (await client.getExtendedProfileProperty(userId, FIELD)) === true
  } catch (error) {
    ignoreExpected(error, 'no field (404), or a server without MSC4133')
    return false
  }
}

/** Sets or deletes the field; a server without MSC4133 is no error. */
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
