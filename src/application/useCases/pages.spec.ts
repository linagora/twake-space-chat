import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import {
  makeAnswerFollowRequest,
  makeFollowPage,
  makeSavePageStyle
} from './pages'
import { makeCreateRoom } from './roomManagement'

const setup = (): {
  roomManagement: InMemoryRoomManagement
  analytics: InMemoryAnalytics
} => ({
  roomManagement: new InMemoryRoomManagement(),
  analytics: new InMemoryAnalytics()
})

describe('createRoom of a Broadcast (D90)', () => {
  it('refuses an open Broadcast whose address is not lowercase letters, digits and dashes', async () => {
    const deps = setup()

    const result = await makeCreateRoom(deps)(
      {
        name: 'Le Figaro',
        topic: '',
        kind: 'page',
        parentSpaceId: null,
        page: { access: 'open', allowsReactions: true, slug: 'Le Figaro' }
      },
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'invalid_address' })
    expect(deps.roomManagement.created).toEqual([])
  })

  it('never puts a Broadcast in a space, and tracks its access', async () => {
    const deps = setup()

    await makeCreateRoom(deps)(
      {
        name: 'Club',
        topic: '',
        kind: 'page',
        parentSpaceId: '!space',
        page: { access: 'approval', allowsReactions: false, slug: '' }
      },
      'pointer'
    )

    expect(deps.roomManagement.created[0]?.parentSpaceId).toBe(null)
    expect(deps.analytics.events[0]).toMatchObject({
      name: 'room_created',
      kind: 'page',
      access: 'approval',
      isPublic: false
    })
  })
})

describe('followPage', () => {
  it('joins an open Broadcast and knocks on one on approval', async () => {
    const deps = setup()
    const follow = makeFollowPage(deps)

    await follow({ roomId: '!open', access: 'open' }, 'pointer')
    await follow({ roomId: '!club', access: 'approval' }, 'pointer')

    expect(deps.roomManagement.joined).toEqual(['!open'])
    expect(deps.roomManagement.knocked).toEqual(['!club'])
    expect(deps.analytics.events.map(event => event.name)).toEqual([
      'page_followed',
      'page_followed'
    ])
  })
})

describe('answerFollowRequest', () => {
  it('approves by an invitation and refuses by a kick', async () => {
    const deps = setup()
    const answer = makeAnswerFollowRequest(deps)

    await answer('!club', '@bob:hs', true, 'pointer')
    await answer('!club', '@eve:hs', false, 'pointer')

    expect(deps.roomManagement.invited).toEqual([
      { roomId: '!club', userId: '@bob:hs' }
    ])
    expect(deps.roomManagement.removed).toEqual([
      { roomId: '!club', userId: '@eve:hs' }
    ])
  })
})

describe('savePageStyle', () => {
  it('takes an image as cover and a #rrggbb colour, nothing else', async () => {
    const deps = setup()
    const save = makeSavePageStyle(deps)

    expect(
      await save(
        '!p',
        {
          cover: {
            name: 'a.pdf',
            mimeType: 'application/pdf',
            data: new Uint8Array()
          }
        },
        'pointer'
      )
    ).toEqual({ ok: false, error: 'not_an_image' })
    expect(await save('!p', { accentColor: 'red' }, 'pointer')).toEqual({
      ok: false,
      error: 'invalid_color'
    })
    expect(await save('!p', { accentColor: '#c0ffee' }, 'pointer')).toEqual({
      ok: true
    })
    expect(deps.roomManagement.pageStyles.get('!p')).toEqual({
      coverUrl: null,
      accentColor: '#c0ffee'
    })
  })
})
