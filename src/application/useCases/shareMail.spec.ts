// An e-mail of Twake Mail shared in Chat (cozy intent SHARE, contract C4).
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Directory } from '@/application/ports/Directory'
import { type Contact } from '@/domain/contact'
import { mailShareText, parseMailShare } from '@/domain/mailShare'
import { messageLink } from '@/domain/permalink'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import { makeStartDirectChat } from './roomManagement'
import { makeFindMailSender, makeShareMail } from './shareMail'

const ORIGIN = 'https://chat.twake.app'

const parsed = parseMailShare({
  subject: 'Quarterly report',
  from: { name: 'Alice Martin', email: 'Alice@Twake.app' },
  date: '2026-12-10T09:30:00.000Z',
  excerpt: 'The numbers are in.',
  mailUrl: 'https://mail.twake.app/#/mailbox/inbox/42'
})
if (!parsed) throw new Error('the e-mail of the specs is not one')
const SHARE = parsed

const ALICE: Contact = {
  userId: '@alice:twake.app',
  displayName: 'Alice M.',
  firstName: null,
  lastName: null,
  emails: ['alice@twake.app'],
  phones: [],
  avatarUrl: null
}

type Sent = { ok: true; eventId: string } | { ok: false; error: string }

const setup = (
  sent: Sent = {
    ok: true,
    eventId: '$mail1'
  }
): {
  shareMail: ReturnType<typeof makeShareMail>
  saveMessage: jest.Mock<Promise<Sent>, [string, string]>
  roomManagement: InMemoryRoomManagement
  analytics: InMemoryAnalytics
} => {
  const saveMessage = jest.fn<Promise<Sent>, [string, string]>(() =>
    Promise.resolve(sent)
  )
  const roomManagement = new InMemoryRoomManagement()
  const analytics = new InMemoryAnalytics()
  const shareMail = makeShareMail({
    messageSender: { saveMessage } as never,
    startDirectChat: makeStartDirectChat({ roomManagement, analytics }),
    analytics
  })
  return { shareMail, saveMessage, roomManagement, analytics }
}

describe('shareMail', () => {
  it('posts one message in the chosen room: the comment, then the quote', async () => {
    const { shareMail, saveMessage } = setup()

    await shareMail({
      share: SHARE,
      target: { roomId: '!team:twake.app' },
      comment: 'Can you look at this?',
      origin: ORIGIN,
      input: 'pointer'
    })

    expect(saveMessage).toHaveBeenCalledTimes(1)
    expect(saveMessage.mock.calls[0]?.slice(0, 2)).toEqual([
      '!team:twake.app',
      mailShareText(SHARE, 'Can you look at this?')
    ])
  })

  it('gives back the room, the event and the permalink of Chat', async () => {
    const { shareMail } = setup()

    expect(
      await shareMail({
        share: SHARE,
        target: { roomId: '!team:twake.app' },
        comment: '',
        origin: ORIGIN,
        input: 'pointer'
      })
    ).toEqual({
      ok: true,
      roomId: '!team:twake.app',
      eventId: '$mail1',
      url: messageLink(ORIGIN, '!team:twake.app', '$mail1')
    })
  })

  it('makes the direct chat with a person when there is none, and posts in it', async () => {
    const { shareMail, saveMessage, roomManagement } = setup()

    const result = await shareMail({
      share: SHARE,
      target: { userId: '@alice:twake.app' },
      comment: '',
      origin: ORIGIN,
      input: 'keyboard'
    })

    expect(roomManagement.directWith).toEqual(['@alice:twake.app'])
    expect(result).toMatchObject({ ok: true })
    expect(saveMessage.mock.calls[0]?.[0]).toBe(
      (result as { roomId: string }).roomId
    )
  })

  it('reuses the direct chat that exists: none is made twice', async () => {
    const { shareMail, roomManagement } = setup()
    const share = {
      share: SHARE,
      target: { userId: '@alice:twake.app' },
      comment: '',
      origin: ORIGIN,
      input: 'pointer'
    } as const

    const first = await shareMail(share)
    const second = await shareMail(share)

    expect(roomManagement.directWith).toEqual(['@alice:twake.app'])
    expect(second).toMatchObject({
      roomId: (first as { roomId: string }).roomId
    })
  })

  it('posts nothing when the direct chat cannot be made, and says why', async () => {
    const { shareMail, saveMessage, roomManagement, analytics } = setup()
    roomManagement.unknownUsers.add('@alice:twake.app')

    const result = await shareMail({
      share: SHARE,
      target: { userId: '@alice:twake.app' },
      comment: '',
      origin: ORIGIN,
      input: 'pointer'
    })

    expect(result).toEqual({ ok: false, error: 'unknown_user' })
    expect(saveMessage).not.toHaveBeenCalled()
    expect(analytics.events).toContainEqual({
      name: 'mail_share_failed',
      errorCode: 'unknown_user'
    })
  })

  it('answers the failure of the send, so that the screen can try again', async () => {
    const { shareMail, analytics } = setup({
      ok: false,
      error: 'connection_failed'
    })

    const result = await shareMail({
      share: SHARE,
      target: { roomId: '!team:twake.app' },
      comment: 'hi',
      origin: ORIGIN,
      input: 'pointer'
    })

    expect(result).toEqual({ ok: false, error: 'connection_failed' })
    expect(analytics.events).toContainEqual({
      name: 'mail_share_failed',
      errorCode: 'connection_failed'
    })
  })

  it('tracks the share with its room and whether a comment came with it, never the mail', async () => {
    const { shareMail, analytics } = setup()

    await shareMail({
      share: SHARE,
      target: { roomId: '!team:twake.app' },
      comment: 'hi',
      origin: ORIGIN,
      input: 'keyboard'
    })

    expect(analytics.events).toContainEqual({
      name: 'mail_shared',
      roomId: '!team:twake.app',
      hasComment: true,
      input: 'keyboard'
    })
    expect(JSON.stringify(analytics.events)).not.toContain('Quarterly')
    expect(JSON.stringify(analytics.events)).not.toContain('twake.app/#/mail')
  })
})

describe('findMailSender', () => {
  const directoryAnswering = (contacts: readonly Contact[]): Directory =>
    Object.assign(new InMemoryDirectory({}), {
      fetchContacts: () => Promise.resolve(contacts)
    })

  it('finds the person of Chat whose e-mail is the one of the sender, whatever its case', async () => {
    const find = makeFindMailSender({ directory: directoryAnswering([ALICE]) })

    expect(await find('Alice@Twake.app')).toEqual(ALICE)
  })

  it('ignores what ToM matched loosely: another person with a similar e-mail', async () => {
    const other = {
      ...ALICE,
      userId: '@al:twake.app',
      emails: ['alice@other.org']
    }
    const find = makeFindMailSender({ directory: directoryAnswering([other]) })

    expect(await find('alice@twake.app')).toBeNull()
  })

  it('finds nobody when ToM knows nobody of that e-mail', async () => {
    const find = makeFindMailSender({ directory: directoryAnswering([]) })

    expect(await find('alice@twake.app')).toBeNull()
  })

  it('finds nobody when ToM is down: the screen lists the rooms alone', async () => {
    const down = Object.assign(new InMemoryDirectory({}), {
      fetchContacts: () => Promise.reject(new Error('down'))
    })

    expect(
      await makeFindMailSender({ directory: down })('a@twake.app')
    ).toBeNull()
  })
})
