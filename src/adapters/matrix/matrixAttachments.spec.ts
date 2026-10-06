import { createClient } from 'matrix-js-sdk'

import { sendAttachment } from './matrixAttachments'

const FILE = {
  name: 'photo.png',
  mimeType: 'image/png',
  data: new Uint8Array([1, 2, 3])
}

/** What the room receives for a file sent without encryption. */
const sendInClear = async (
  file: Parameters<typeof sendAttachment>[2]
): Promise<unknown> => {
  const client = createClient({ baseUrl: 'http://localhost' })
  jest
    .spyOn(client, 'uploadContent')
    .mockResolvedValue({ content_uri: 'mxc://a/b' })
  const sendMessage = jest
    .spyOn(client, 'sendMessage')
    .mockResolvedValue({ event_id: '$sent' })

  await sendAttachment(client, '!a', file, false)

  return sendMessage.mock.calls[0]?.[2]
}

describe('sendAttachment', () => {
  it('sends the name of the file as the body when there is no caption', async () => {
    const content = await sendInClear(FILE)

    expect(content).toMatchObject({ msgtype: 'm.image', body: 'photo.png' })
    expect(content).not.toHaveProperty('filename')
  })

  it('sends the caption as the body and keeps the name in filename', async () => {
    const content = await sendInClear({ ...FILE, caption: 'Our new office' })

    expect(content).toMatchObject({
      msgtype: 'm.image',
      body: 'Our new office',
      filename: 'photo.png'
    })
  })
})
