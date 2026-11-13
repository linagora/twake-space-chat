import { createClient, type MatrixClient } from 'matrix-js-sdk'

import { type AttachmentUpload } from '@/domain/attachment'
import { PAGE_STYLE_TYPE } from '@/domain/extensions'

import { MatrixRoomManagement } from './MatrixRoomManagement'
import { makeStateRoom, ROOM_ID, ME } from './testing'

const COVER: AttachmentUpload = {
  name: 'cover.png',
  mimeType: 'image/png',
  data: new Uint8Array([1, 2, 3])
}

function fakeClient(style: object | null = null): {
  client: MatrixClient
  rooms: MatrixRoomManagement
} {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  jest
    .spyOn(client, 'getRoom')
    .mockReturnValue(
      style === null
        ? makeStateRoom([])
        : makeStateRoom([{ type: PAGE_STYLE_TYPE, content: style }])
    )
  return { client, rooms: new MatrixRoomManagement(client) }
}

afterEach(() => jest.restoreAllMocks())

describe('fetchPageStyle', () => {
  it('reads the cover and the accent colour of the page', async () => {
    const { rooms } = fakeClient({
      cover_url: 'mxc://x/cover',
      accent_color: '#ff0000'
    })

    await expect(rooms.fetchPageStyle(ROOM_ID)).resolves.toEqual({
      coverUrl: 'mxc://x/cover',
      accentColor: '#ff0000'
    })
  })

  it('has no style before the owner sets one', async () => {
    const { rooms } = fakeClient()

    await expect(rooms.fetchPageStyle(ROOM_ID)).resolves.toEqual({
      coverUrl: null,
      accentColor: null
    })
  })

  it('ignores values that are not text', async () => {
    const { rooms } = fakeClient({ cover_url: 4, accent_color: ['red'] })

    await expect(rooms.fetchPageStyle(ROOM_ID)).resolves.toEqual({
      coverUrl: null,
      accentColor: null
    })
  })

  it('has no style for a room the client does not know', async () => {
    const { client, rooms } = fakeClient()
    jest.spyOn(client, 'getRoom').mockReturnValue(null)

    await expect(rooms.fetchPageStyle(ROOM_ID)).resolves.toEqual({
      coverUrl: null,
      accentColor: null
    })
  })
})

describe('savePageStyle', () => {
  it('uploads a new cover and keeps the colour already set', async () => {
    const { client, rooms } = fakeClient({
      cover_url: 'mxc://x/old',
      accent_color: '#ff0000'
    })
    const upload = jest
      .spyOn(client, 'uploadContent')
      .mockResolvedValue({ content_uri: 'mxc://x/new' })
    const send = jest.spyOn(client, 'sendStateEvent').mockResolvedValue({
      event_id: '$e'
    })

    await expect(
      rooms.savePageStyle(ROOM_ID, { cover: COVER })
    ).resolves.toEqual({ ok: true })

    expect(upload).toHaveBeenCalledWith(expect.any(Blob), {
      type: 'image/png',
      name: 'cover.png'
    })
    expect(send).toHaveBeenCalledWith(
      ROOM_ID,
      PAGE_STYLE_TYPE,
      { cover_url: 'mxc://x/new', accent_color: '#ff0000' },
      ''
    )
  })

  it('changes the colour and keeps the cover without uploading', async () => {
    const { client, rooms } = fakeClient({ cover_url: 'mxc://x/old' })
    const upload = jest.spyOn(client, 'uploadContent')
    const send = jest.spyOn(client, 'sendStateEvent').mockResolvedValue({
      event_id: '$e'
    })

    await rooms.savePageStyle(ROOM_ID, { accentColor: '#00ff00' })

    expect(upload).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledWith(
      ROOM_ID,
      PAGE_STYLE_TYPE,
      { cover_url: 'mxc://x/old', accent_color: '#00ff00' },
      ''
    )
  })

  it('writes an empty style for a page that has none and sets none', async () => {
    const { client, rooms } = fakeClient()
    const send = jest.spyOn(client, 'sendStateEvent').mockResolvedValue({
      event_id: '$e'
    })

    await rooms.savePageStyle(ROOM_ID, {})

    expect(send).toHaveBeenCalledWith(ROOM_ID, PAGE_STYLE_TYPE, {}, '')
  })

  it('sends nothing when the cover cannot be uploaded', async () => {
    const { client, rooms } = fakeClient()
    jest.spyOn(client, 'uploadContent').mockRejectedValue(new Error('boom'))
    const send = jest.spyOn(client, 'sendStateEvent')

    await expect(
      rooms.savePageStyle(ROOM_ID, { cover: COVER })
    ).resolves.toEqual({ ok: false, error: 'request_failed' })
    expect(send).not.toHaveBeenCalled()
  })
})

describe('saveRoomSettings', () => {
  const settingsClient = (): {
    rooms: MatrixRoomManagement
    name: jest.SpyInstance
    topic: jest.SpyInstance
  } => {
    const { client, rooms } = fakeClient()
    return {
      rooms,
      name: jest.spyOn(client, 'setRoomName').mockResolvedValue({
        event_id: '$n'
      }),
      topic: jest.spyOn(client, 'setRoomTopic').mockResolvedValue({
        event_id: '$t'
      })
    }
  }

  it('changes the name and the topic', async () => {
    const { rooms, name, topic } = settingsClient()

    await expect(
      rooms.saveRoomSettings(ROOM_ID, { name: 'New', topic: 'About' })
    ).resolves.toEqual({ ok: true })

    expect(name).toHaveBeenCalledWith(ROOM_ID, 'New')
    expect(topic).toHaveBeenCalledWith(ROOM_ID, 'About')
  })

  it('changes only what it is given, an empty topic included', async () => {
    const { rooms, name, topic } = settingsClient()

    await rooms.saveRoomSettings(ROOM_ID, { topic: '' })
    expect(topic).toHaveBeenCalledWith(ROOM_ID, '')
    expect(name).not.toHaveBeenCalled()

    topic.mockClear()
    await rooms.saveRoomSettings(ROOM_ID, { name: 'Only' })
    expect(name).toHaveBeenCalledWith(ROOM_ID, 'Only')
    expect(topic).not.toHaveBeenCalled()
  })

  it('keeps the topic when the name is refused', async () => {
    const { rooms, name, topic } = settingsClient()
    name.mockRejectedValue(new Error('boom'))

    await expect(
      rooms.saveRoomSettings(ROOM_ID, { name: 'New', topic: 'About' })
    ).resolves.toEqual({ ok: false, error: 'request_failed' })
    expect(topic).not.toHaveBeenCalled()
  })
})
