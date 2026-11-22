/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type NotificationLevel } from '@/domain/notifications'
import { type Result } from '@/domain/result'
import en from '@/locales/en.json'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { InfoPanel } from './InfoPanel'
import { LiveUpdates } from './LiveUpdates'

// The notification level of a room, room info › More (bench of 2026-11-21: on
// a saturated server the old level stayed on screen, and a refused change
// said nothing):
// - the level chosen shows at once, before the server answers;
// - a refusal puts the old one back and says so in a toast (errors are
//   toasts);
// - after a success the level shown is the new one, also while the push
//   rules have not come back with the sync;
// - rules changed elsewhere show when the sync brings them.

const ROOM = '!info:localhost'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useParams: () => ({}),
  useMatch: () => null
}))
// The real English strings: the words the user reads
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, string>) => {
      const found = key
        .split('.')
        .reduce<unknown>(
          (node, part) =>
            typeof node === 'object' && node !== null
              ? (node as Record<string, unknown>)[part]
              : undefined,
          en
        )
      return typeof found === 'string'
        ? found.replace(
            /%\{(\w+)\}/g,
            (_, name: string) => params?.[name] ?? ''
          )
        : key
    },
    lang: 'en'
  })
}))

const LABELS: Record<NotificationLevel, RegExp> = {
  all: /Every message/,
  mentions: /Mentions only/,
  none: /^Nothing/
}

type Answer = Result<RoomRequestError>

/**
 * The info of a room at « Every message ». `server`: what the homeserver
 * does with a new level, in place of the fake that saves and shows at once.
 */
function setup(server?: () => Promise<Answer>): {
  repository: InMemoryChatRepository
  saved: jest.SpyInstance | null
} {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'General' })],
    infos: [
      {
        roomId: ROOM,
        name: 'General',
        avatarUrl: null,
        memberCount: 3,
        description: null,
        shareAlias: null,
        notificationLevel: 'all'
      }
    ],
    messages: { [ROOM]: [] }
  })
  repository.syncState = 'ready'
  // Before the app is built: it must be the server the screen talks to
  const saved = server
    ? jest.spyOn(repository, 'saveNotificationLevel').mockImplementation(server)
    : null
  renderInChatApp(
    // As the app: the changes of the account reach the screens
    withToasts(
      <>
        <LiveUpdates />
        <InfoPanel roomId={ROOM} onClose={() => undefined} />
      </>
    ),
    repository
  )
  return { repository, saved }
}

async function openMore(): Promise<void> {
  if (screen.queryByRole('menu')) return
  fireEvent.click(await screen.findByTestId('info-more'))
  await screen.findByRole('menu')
}

/** The level the menu of « More » says is chosen. */
async function checkedLevel(): Promise<string[]> {
  await openMore()
  return screen
    .getAllByRole('menuitemradio')
    .filter(item => item.getAttribute('aria-checked') === 'true')
    .map(item => item.textContent)
}

async function choose(level: NotificationLevel): Promise<void> {
  await openMore()
  fireEvent.click(screen.getByRole('menuitemradio', { name: LABELS[level] }))
}

/** The time for an answer to be handled, and for a refetch after it. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 400))
  })

/**
 * The push rules as the sync brings them: the adapter tells them as a change
 * of everything, so that the view of the open room is read again.
 */
async function syncBringsRules(
  repository: InMemoryChatRepository,
  level: NotificationLevel
): Promise<void> {
  const tell = jest
    .spyOn(repository, 'notifyChange')
    .mockImplementation(() => undefined)
  await InMemoryChatRepository.prototype.saveNotificationLevel.call(
    repository,
    ROOM,
    level
  )
  tell.mockRestore()
  act(() => {
    repository.notifyChange([{ kind: 'all' }])
  })
  await settle()
}

describe('the notification level of a room, in « More » of its info', () => {
  it('shows the level chosen at once, while the server has not answered', async () => {
    let answer: (result: Answer) => void = () => undefined
    const { saved } = setup(
      () =>
        new Promise<Answer>(resolve => {
          answer = resolve
        })
    )
    expect(await checkedLevel()).toEqual([expect.stringMatching(LABELS.all)])

    await choose('mentions')

    await waitFor(async () => {
      expect(await checkedLevel()).toEqual([
        expect.stringMatching(LABELS.mentions)
      ])
    })
    expect(saved).toHaveBeenCalledWith(ROOM, 'mentions')
    await act(async () => {
      answer({ ok: true })
      await Promise.resolve()
    })
  })

  it('puts the old level back when the server refuses', async () => {
    const { saved } = setup(() =>
      Promise.resolve({ ok: false, error: 'request_failed' })
    )
    await checkedLevel()

    await choose('none')
    await settle()

    expect(saved).toHaveBeenCalledWith(ROOM, 'none')
    expect(await checkedLevel()).toEqual([expect.stringMatching(LABELS.all)])
  })

  it('says a refusal in an error toast, which stays until closed', async () => {
    setup(() => Promise.resolve({ ok: false, error: 'request_failed' }))
    await checkedLevel()

    await choose('none')

    const toast = await screen.findByRole('alert')
    expect(toast.textContent).toMatch(/The action failed/)
    // Never an alert inside the menu
    expect(screen.queryByRole('menu')?.contains(toast) ?? false).toBe(false)
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })

  it('keeps the new level after a success, while the push rules have not come back', async () => {
    // As the homeserver: the write is accepted, the rules come with the sync
    const { repository, saved } = setup(() => Promise.resolve({ ok: true }))
    await checkedLevel()

    await choose('mentions')
    await settle()

    expect(saved).toHaveBeenCalledWith(ROOM, 'mentions')
    expect(await checkedLevel()).toEqual([
      expect.stringMatching(LABELS.mentions)
    ])
    expect(screen.queryByRole('alert')).toBeNull()

    await syncBringsRules(repository, 'mentions')
    expect(await checkedLevel()).toEqual([
      expect.stringMatching(LABELS.mentions)
    ])
  })

  it('shows a level changed on another device once the sync brings the push rules', async () => {
    const { repository } = setup()
    expect(await checkedLevel()).toEqual([expect.stringMatching(LABELS.all)])

    await syncBringsRules(repository, 'none')

    await waitFor(async () => {
      expect(await checkedLevel()).toEqual([expect.stringMatching(LABELS.none)])
    })
  })

  it('goes back to an accepted level the view has not read yet when the next change is refused', async () => {
    // « Mentions » is accepted, its rules not back yet; « Nothing » is refused
    const answers: Answer[] = [
      { ok: true },
      { ok: false, error: 'request_failed' }
    ]
    const { saved } = setup(() =>
      Promise.resolve(answers.shift() ?? { ok: true })
    )
    await checkedLevel()
    await choose('mentions')
    await settle()
    expect(await checkedLevel()).toEqual([
      expect.stringMatching(LABELS.mentions)
    ])

    await choose('none')

    // Read before the menu opens again: an open menu hides the rest
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /The action failed/
    )
    expect(saved).toHaveBeenLastCalledWith(ROOM, 'none')
    expect(await checkedLevel()).toEqual([
      expect.stringMatching(LABELS.mentions)
    ])
    // The toast stays until closed, behind the menu too
    expect(screen.getByRole('alert', { hidden: true })).toBeTruthy()
  })

  it('shows a level changed on another device after the view caught up with the one chosen here', async () => {
    const { repository } = setup(() => Promise.resolve({ ok: true }))
    await checkedLevel()
    await choose('mentions')
    await settle()
    await syncBringsRules(repository, 'mentions')
    expect(await checkedLevel()).toEqual([
      expect.stringMatching(LABELS.mentions)
    ])

    await syncBringsRules(repository, 'none')

    await waitFor(async () => {
      expect(await checkedLevel()).toEqual([expect.stringMatching(LABELS.none)])
    })
  })
})
