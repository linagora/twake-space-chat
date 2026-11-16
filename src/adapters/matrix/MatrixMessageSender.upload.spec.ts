import { createClient, HTTPError, MatrixError } from 'matrix-js-sdk'

import { MatrixMessageSender } from './MatrixMessageSender'

const FILE = {
  name: 'report.pdf',
  mimeType: 'application/pdf',
  data: new Uint8Array(4_500_000)
}

/** A sender whose upload is refused by the server with `failure`. */
function senderRefusedWith(failure: Error): MatrixMessageSender {
  const client = createClient({ baseUrl: 'http://localhost' })
  const room = {
    hasEncryptionStateEvent: () => false,
    getLiveTimeline: () => ({
      getState: () => ({ getStateEvents: () => ({}) })
    })
  }
  jest.spyOn(client, 'getRoom').mockReturnValue(room as never)
  jest.spyOn(client, 'uploadContent').mockRejectedValue(failure)
  return new MatrixMessageSender(client, () => undefined)
}

describe('saveAttachment, an upload the server refuses', () => {
  it('says too_large for M_TOO_LARGE (the media repository of Synapse)', async () => {
    const sender = senderRefusedWith(
      new MatrixError(
        { errcode: 'M_TOO_LARGE', error: 'Upload request body is too large' },
        413
      )
    )

    expect(await sender.saveAttachment('!a', FILE, null, null)).toEqual({
      ok: false,
      error: 'too_large'
    })
  })

  it('says too_large for a bare HTTP 413 (a proxy in front of the server)', async () => {
    const sender = senderRefusedWith(
      new HTTPError('413 Request Entity Too Large', 413)
    )

    expect(await sender.saveAttachment('!a', FILE, null, null)).toEqual({
      ok: false,
      error: 'too_large'
    })
  })

  it('keeps request_failed for another failure, which may work again', async () => {
    const sender = senderRefusedWith(
      new MatrixError({ errcode: 'M_UNKNOWN' }, 502)
    )

    expect(await sender.saveAttachment('!a', FILE, null, null)).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})
