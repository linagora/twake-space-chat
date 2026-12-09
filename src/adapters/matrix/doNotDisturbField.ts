import { type MatrixClient } from 'matrix-js-sdk'

import { DO_NOT_DISTURB_PROFILE_FIELD as FIELD } from '@/domain/extensions'

/** True only for a field that is `true`; any error (404, no MSC4133) is false. */
export async function readDoNotDisturb(
  client: MatrixClient,
  userId: string
): Promise<boolean> {
  try {
    return (await client.getExtendedProfileProperty(userId, FIELD)) === true
    // eslint-disable-next-line no-restricted-syntax -- expected: no field (404), or a server without MSC4133
  } catch {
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
    // eslint-disable-next-line no-restricted-syntax -- expected: a server without MSC4133
  } catch {
    // The moon is missing for the others; the presence still says away
  }
}
