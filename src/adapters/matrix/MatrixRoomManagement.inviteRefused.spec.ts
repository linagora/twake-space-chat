import { MatrixError, createClient } from 'matrix-js-sdk'

import { MatrixRoomManagement } from './MatrixRoomManagement'

// Issue #1204: the server refuses an invitation for a reason the user can
// read, not a bare « forbidden ». Synapse's two refusals, both HTTP 403:
//  - FederationDeniedError (synapse/api/errors.py): errcode M_FORBIDDEN, error
//    « Federation denied with <server>. » (the other server is not on the
//    federation whitelist);
//  - an invite refused by the invitee's filter: errcode M_INVITE_BLOCKED
//    (Matrix spec, 403, « You are not permitted to invite this user. »).

function invite(error: MatrixError): Promise<unknown> {
  const fake = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: '@alice:twake.app'
  })
  jest.spyOn(fake, 'getProfileInfo').mockResolvedValue({} as never)
  jest.spyOn(fake, 'invite').mockRejectedValue(error)
  jest.spyOn(fake, 'getRoom').mockReturnValue({
    getMember: () => null
  } as never)
  return new MatrixRoomManagement(fake).saveMemberInvite(
    '!r:twake.app',
    '@bob:linagora.com'
  )
}

describe('MatrixRoomManagement.saveMemberInvite, refused by the server', () => {
  it('says the servers may not talk to each other when federation is denied', async () => {
    await expect(
      invite(
        new MatrixError(
          {
            errcode: 'M_FORBIDDEN',
            error: 'Federation denied with linagora.com.'
          },
          403
        )
      )
    ).resolves.toEqual({ ok: false, error: 'federation_restricted' })
  })

  it('says the server rejected the invitation when the invitee blocks it', async () => {
    await expect(
      invite(
        new MatrixError(
          {
            errcode: 'M_INVITE_BLOCKED',
            error: 'You are not permitted to invite this user.'
          },
          403
        )
      )
    ).resolves.toEqual({ ok: false, error: 'invite_rejected' })
  })

  it('keeps « forbidden » for a refusal that says nothing more (no right to invite)', async () => {
    await expect(
      invite(
        new MatrixError(
          {
            errcode: 'M_FORBIDDEN',
            error: "You don't have permission to invite users"
          },
          403
        )
      )
    ).resolves.toEqual({ ok: false, error: 'forbidden' })
  })
})
