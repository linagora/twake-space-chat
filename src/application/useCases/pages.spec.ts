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

  it('creates a Broadcast in the space asked for (D688)', async () => {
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

    expect(deps.roomManagement.created[0]?.parentSpaceId).toBe('!space')
  })

  it('tracks the access of a Broadcast', async () => {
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

  // Need of 2026-11-09 (« every choice of personalisation tracked »): the save
  // of the colour says the colour chosen, not only that it was saved
  it('tracks the colour chosen for the page', async () => {
    const deps = setup()

    await makeSavePageStyle(deps)('!p', { accentColor: '#c0ffee' }, 'pointer')

    expect(deps.analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'page_style_saved',
        roomId: '!p',
        field: 'accent_color',
        color: '#c0ffee'
      })
    )
  })

  // A save that fails or hangs still counts as a choice made
  it('tracks the choice before the page is saved', async () => {
    const deps = setup()
    let seenAtSave: readonly unknown[] = []
    jest.spyOn(deps.roomManagement, 'savePageStyle').mockImplementation(() => {
      seenAtSave = [...deps.analytics.events]
      return Promise.resolve({ ok: true })
    })

    await makeSavePageStyle(deps)('!p', { accentColor: '#c0ffee' }, 'pointer')

    expect(seenAtSave).toEqual([
      expect.objectContaining({ name: 'page_style_saved', color: '#c0ffee' })
    ])
  })

  // Only a colour of the page goes out: what was typed in its place, never
  it('tracks a colour refused without it, then the refusal', async () => {
    const deps = setup()

    await makeSavePageStyle(deps)('!p', { accentColor: 'red' }, 'pointer')

    expect(deps.analytics.events).toStrictEqual([
      {
        name: 'page_style_saved',
        roomId: '!p',
        input: 'pointer',
        field: 'accent_color'
      },
      {
        name: 'page_style_save_failed',
        roomId: '!p',
        errorCode: 'invalid_color'
      }
    ])
    expect(JSON.stringify(deps.analytics.events)).not.toMatch(/"red"/)
  })
})
