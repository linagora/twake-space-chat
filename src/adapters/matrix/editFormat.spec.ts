import { EventType, MatrixEvent } from 'matrix-js-sdk'

import { buildCaptionEdit } from './matrixAttachments'
import { buildEditContent, buildTextContent } from './mentionContent'
import { readMessages } from './readMessages'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

// Issue #1160: formatting added while editing a sent message must render as
// in a message sent with it, never as raw markup (`**My text**`).

const FORMATS = [
  ['bold', '**My text**', '<strong>My text</strong>'],
  ['italic', '*My text*', '<em>My text</em>'],
  ['underline', '<u>My text</u>', '<u>My text</u>'],
  ['strike', '~~My text~~', '<del>My text</del>'],
  ['code', '`My text`', '<code>My text</code>']
] as const

const TEXT = { msgtype: 'm.text', body: 'My text', 'm.mentions': {} }

const PHOTO = {
  msgtype: 'm.image',
  body: 'My text',
  filename: 'photo.png',
  url: 'mxc://twake.app/photo',
  info: { mimetype: 'image/png', size: 3 },
  'm.mentions': {}
}

describe.each(FORMATS)('%s added while editing', (_name, markup, html) => {
  it('a text message is corrected with its formatted body', () => {
    const edit = buildEditContent(markup, TEXT, [], false)

    expect(edit['m.new_content']).toMatchObject({
      body: markup,
      format: 'org.matrix.custom.html',
      formatted_body: html
    })
  })

  it('the caption of a photo is corrected with its formatted body', () => {
    const edit = buildCaptionEdit(PHOTO, markup)

    expect(edit).toMatchObject({
      body: markup,
      format: 'org.matrix.custom.html',
      formatted_body: html
    })
  })
})

it('an edited text message is built as a sent one is', () => {
  const edit = buildEditContent('**My text**', undefined, [], false)

  expect(edit['m.new_content']).toEqual(buildTextContent('**My text**', []))
})

it('a text message edited with bold reads as formatted, not as raw markup', async () => {
  const room = makeRoom()
  const edit = buildEditContent('**My text**', TEXT, [], false)
  await room.addLiveEvents(
    [
      makeEvent('$1', ME, 'My text', undefined, 1),
      new MatrixEvent({
        event_id: '$edit',
        room_id: ROOM_ID,
        sender: ME,
        type: EventType.RoomMessage,
        origin_server_ts: 2,
        content: {
          ...edit,
          'm.relates_to': { rel_type: 'm.replace', event_id: '$1' }
        }
      })
    ],
    { addToState: false }
  )

  const [message] = readMessages(room, ME)

  expect(message?.html).toBe('<strong>My text</strong>')
})
