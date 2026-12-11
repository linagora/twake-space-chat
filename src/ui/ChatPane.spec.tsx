/** @jest-environment jsdom */
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within
} from '@testing-library/react'

import { type AssistantConsent } from '@/domain/assistantConsent'
import { type Message } from '@/domain/message'
import { type Room } from '@/domain/room'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { aMessage } from '@/test/builders'
import { routerState } from '@/test/chatPaneMocks'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  ADD_PEER,
  ASSISTANT_ROOM,
  BOT,
  DESKTOP,
  DIRECT,
  ME,
  OWNER,
  PEER,
  PEER_ADDED,
  PHONE,
  type Pane,
  type PaneProps,
  ROOM,
  ROOM_EVENTS,
  type Seed,
  UNBLOCK_PEER,
  aContact,
  anInfo,
  atWidth,
  boxesUpToTimeline,
  channel,
  composerField,
  direct,
  directInfo,
  followsTheLines,
  openHeaderMenu,
  opened,
  pressEscape,
  renderPane,
  setUpChatPaneSpec,
  typeInto
} from '@/test/chatPaneSpec'
import { hoverOn } from '@/test/engageMessage'
import { type InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryCalendarAvailability } from '@/test/fakes/InMemoryCalendarAvailability'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { formatShortDate } from '@/ui/format'
import { setRoomSearchMatches } from '@/ui/roomSearchMatches'

/*
 * The conversation pane (header, waits, empty states, composer area, head of
 * the timeline, search bar, banners of a direct message): what the user
 * sees, whatever parts the pane is split into.
 */

// react-router ships as ES modules only
jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

describe('ChatPane', () => {
  setUpChatPaneSpec()

  describe('header', () => {
    it('counts the members of a channel under its name', async () => {
      renderPane({ room: channel(), info: anInfo({ memberCount: 3 }) })

      await opened()
      expect(screen.getByTestId('pane-subtitle').textContent).toBe(
        'info.members {"smart_count":3}'
      )
    })

    it('opens the info of the room from its name', async () => {
      const onToggleInfo = jest.fn()
      renderPane({ room: channel(), info: anInfo() }, { onToggleInfo })

      await opened()
      fireEvent.click(screen.getByRole('button', { name: 'General' }))

      expect(onToggleInfo).toHaveBeenCalledTimes(1)
    })

    it('has the search and the « … » menu', async () => {
      const onSearch = jest.fn()
      renderPane({ room: channel(), info: anInfo() }, { onSearch })

      await opened()
      expect(screen.getByTestId('header-more')).toBeTruthy()
      fireEvent.click(screen.getByTestId('header-search'))
      expect(onSearch).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId('info-toggle')).toBeNull()
    })

    it('gives a direct message the status of the person, never a member count', async () => {
      renderPane(DIRECT)

      await opened('Peer')
      // No status nor presence known: the line under the name stays empty
      expect(screen.getByTestId('pane-subtitle').textContent).toBe('')
      expect(screen.queryByText(/info\.members/)).toBeNull()
    })

    // Emil audit, 2026-12-03 (layout-shift): the status and the presence
    // are read after the header shows; D466 gives a direct message its
    // `status · presence` line whatever it holds, so the line keeps its
    // height from the first render, whether or not something comes
    it('keeps the height of the line under the name of a direct message while nothing is known of the person', async () => {
      renderPane(DIRECT)

      await opened('Peer')
      const line = screen.getByTestId('pane-subtitle')
      expect(line.textContent).toBe('')
      expect(parseFloat(getComputedStyle(line).minHeight) || 0).toBeGreaterThan(
        0
      )
    })

    // Emil audit, 2026-12-03 (layout-shift): the banner held its place under
    // the header while the pins were fetched. The header now floats over the
    // conversation (2026-12-09), the pill takes none of its height: nothing
    // to reserve, and no banner (or placeholder of it) while the pins load
    describe('the pinned pill while the pins are being fetched', () => {
      const said = aMessage({ id: '$said', text: 'the agenda' })
      const other = aMessage({ id: '$other', text: 'hello there' })
      const pillIn = (): HTMLElement | null =>
        within(screen.getByTestId('pane-header')).queryByRole('button', {
          name: /chat\.pinned/
        })

      it('reserves nothing when the room has no pins', async () => {
        renderPane({
          room: channel(),
          info: anInfo(),
          messages: [said, other],
          isPinsPending: true
        })

        await screen.findByText('hello there')
        expect(pillIn()).toBeNull()
        expect(screen.queryByTestId('pinned-banner')).toBeNull()
      })

      it('goes away once the pins answer when none of them can be read', async () => {
        renderPane({
          room: channel(),
          info: anInfo(),
          messages: [other],
          pinnedIds: ['$gone']
        })

        await screen.findByText('hello there')
        await waitFor(() => {
          expect(pillIn()).toBeNull()
        })
      })
    })

    // #1297, D761: the person of the open direct message is read every
    // 15 s; the authors of a channel once a minute
    describe('the presence it watches', () => {
      function watchedPresence(): {
        presence: InMemoryPresence
        watched: unknown[][]
      } {
        const presence = new InMemoryPresence()
        const watched: unknown[][] = []
        presence.subscribeShown = (...watch: unknown[]) => {
          watched.push(watch)
          return () => undefined
        }
        return { presence, watched }
      }

      it('watches the person of a direct message as a priority', async () => {
        const { presence, watched } = watchedPresence()
        presence.statuses.set(PEER, 'Lunch')
        renderPane({ ...DIRECT, presence })

        await opened('Peer')
        await waitFor(() => {
          expect(screen.getByTestId('pane-subtitle').textContent).toContain(
            'Lunch'
          )
        })
        expect(watched).toContainEqual([PEER, { priority: true }])
      })

      it('watches the author of a message of a channel with no priority', async () => {
        const { presence, watched } = watchedPresence()
        renderPane({
          room: channel(),
          info: anInfo(),
          memberIds: [ME, PEER],
          messages: [aMessage({ senderId: PEER, senderName: 'Peer' })],
          presence
        })

        await opened()
        await waitFor(() => {
          expect(watched.map(watch => watch[0])).toContain(PEER)
        })
        expect(watched).not.toContainEqual([PEER, { priority: true }])
      })
    })

    // « In a meeting until 15:00 » under the name of the person of a direct
    // message, when they are busy now in Twake Calendar (D466 line)
    describe('the busy line of a direct message', () => {
      const H = 3_600_000
      const book = [{ ...aContact(PEER, 'Peer'), emails: ['peer@twake.test'] }]
      const calendarBusyNow = (): InMemoryCalendarAvailability => {
        const calendar = new InMemoryCalendarAvailability()
        calendar.setBusy('peer@twake.test', [
          { start: Date.now() - H, end: Date.now() + H }
        ])
        return calendar
      }

      it('says that the person is in a meeting, next to their status', async () => {
        const presence = new InMemoryPresence()
        presence.statuses.set(PEER, 'Lunch')
        renderPane({
          ...DIRECT,
          presence,
          contacts: book,
          calendar: calendarBusyNow()
        })

        await opened('Peer')
        const line = await screen.findByTestId('status-line-busy')
        expect(line.textContent).toContain('status.busyUntil')
        expect(screen.getByTestId('pane-subtitle').textContent).toContain(
          'Lunch'
        )
      })

      it('says nothing when the person is free', async () => {
        const calendar = new InMemoryCalendarAvailability()
        const presence = new InMemoryPresence()
        presence.statuses.set(PEER, 'Lunch')
        renderPane({ ...DIRECT, presence, contacts: book, calendar })

        await opened('Peer')
        await waitFor(() => {
          expect(calendar.asked.length).toBeGreaterThan(0)
        })
        expect(screen.queryByTestId('status-line-busy')).toBeNull()
      })

      it('says nothing without the calendar of the deployment', async () => {
        const presence = new InMemoryPresence()
        presence.statuses.set(PEER, 'Lunch')
        renderPane({ ...DIRECT, presence, contacts: book })

        await opened('Peer')
        await waitFor(() => {
          expect(screen.getByTestId('pane-subtitle').textContent).toContain(
            'Lunch'
          )
        })
        expect(screen.queryByTestId('status-line-busy')).toBeNull()
      })

      it('says nothing in a channel, where no one is the person in focus', async () => {
        const calendar = calendarBusyNow()
        renderPane({
          room: channel(),
          info: anInfo(),
          memberIds: [ME, PEER],
          contacts: book,
          calendar
        })

        await opened()
        expect(screen.queryByTestId('status-line-busy')).toBeNull()
        expect(calendar.asked).toEqual([])
      })
    })

    it('marks a room where an assistant reads along', async () => {
      renderPane({ room: channel({ hasAssistant: true }), info: anInfo() })

      await opened()
      expect(screen.getByTestId('header-assistant')).toBeTruthy()
    })

    it('puts the search in the « … » on a phone, with the way back to the list', async () => {
      atWidth(PHONE)
      renderPane({ room: channel(), info: anInfo() })

      await opened()
      expect(screen.getByTestId('back-to-list')).toBeTruthy()
      expect(screen.getByTestId('header-more')).toBeTruthy()
      expect(screen.queryByTestId('header-search')).toBeNull()
    })

    it('says it is loading while the room has not come', async () => {
      renderPane({ syncState: 'initial' })

      expect(
        await screen.findByRole('heading', { level: 1, name: 'common.loading' })
      ).toBeTruthy()
    })

    it('draws the avatar of the room beside its name', async () => {
      renderPane({ room: channel(), info: anInfo() })

      await opened()
      expect(
        within(screen.getByTestId('pane-header')).getByText('GE')
      ).toBeTruthy()
    })

    it('marks no room where no assistant reads', async () => {
      renderPane({ room: channel(), info: anInfo() })

      await opened()
      expect(screen.queryByTestId('header-assistant')).toBeNull()
    })

    it('has no button to fold the list outside a call', async () => {
      renderPane({ room: channel(), info: anInfo() })

      await opened()
      expect(screen.queryByTestId('fold-list')).toBeNull()
    })

    it('starts a call from a room', async () => {
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()],
        hasCalls: true
      })

      expect(await screen.findByTestId('start-call')).toBeTruthy()
    })

    it('starts no call from the room of the assistant', async () => {
      renderPane({ ...ASSISTANT_ROOM, messages: [aMessage()], hasCalls: true })

      await opened('Assistant')
      await screen.findByTestId('header-more')
      expect(screen.queryByTestId('start-call')).toBeNull()
    })

    it('opens the info from « Group info » of the « … », and leaves it open', async () => {
      const onToggleInfo = jest.fn()
      renderPane({ room: channel(), info: anInfo() }, { onToggleInfo })

      await opened()
      fireEvent.click(screen.getByTestId('header-more'))
      fireEvent.click(await screen.findByTestId('menu-room-info'))
      expect(onToggleInfo).toHaveBeenCalledTimes(1)
    })

    it('keeps the info open from « Group info » of the « … »', async () => {
      const onToggleInfo = jest.fn()
      renderPane(
        { room: channel(), info: anInfo() },
        { onToggleInfo, isInfoOpen: true }
      )

      await opened()
      fireEvent.click(screen.getByTestId('header-more'))
      fireEvent.click(await screen.findByTestId('menu-room-info'))
      expect(onToggleInfo).not.toHaveBeenCalled()
    })
  })

  describe('inside Twake Space', () => {
    it('has the toggle of the side pane, without search, menu or way back', async () => {
      const onToggleInfo = jest.fn()
      renderPane(
        { room: channel(), info: anInfo(), messages: [aMessage()] },
        { isEmbedded: true, onToggleInfo }
      )

      const toggle = await screen.findByTestId('info-toggle')
      expect(toggle.getAttribute('aria-pressed')).toBe('false')
      expect(screen.queryByTestId('header-search')).toBeNull()
      expect(screen.queryByTestId('header-more')).toBeNull()
      fireEvent.click(toggle)
      expect(onToggleInfo).toHaveBeenCalledTimes(1)
    })

    it('presses the toggle while the info is open', async () => {
      renderPane(
        { room: channel(), info: anInfo(), messages: [aMessage()] },
        { isEmbedded: true, isInfoOpen: true }
      )

      const toggle = await screen.findByTestId('info-toggle')
      expect(toggle.getAttribute('aria-pressed')).toBe('true')
    })

    it('draws neither the avatar nor the mark of an assistant', async () => {
      renderPane(
        {
          room: channel({ hasAssistant: true }),
          info: anInfo(),
          messages: [aMessage()]
        },
        { isEmbedded: true }
      )

      const header = within(await screen.findByTestId('pane-header'))
      await screen.findByTestId('info-toggle')
      expect(header.queryByText('GE')).toBeNull()
      expect(screen.queryByTestId('header-assistant')).toBeNull()
    })

    it('greets an empty conversation with its own card', async () => {
      renderPane({ room: channel(), info: anInfo() }, { isEmbedded: true })

      const empty = await screen.findByTestId('empty-conversation')
      expect(within(empty).getByText('chat.emptyEmbed')).toBeTruthy()
      expect(composerField()).toBeTruthy()
    })
  })

  describe('waiting for the room', () => {
    // Feedback 2026-11-18: the header jumped when the room came (no avatar,
    // a « Loading » title, then both): its place is held meanwhile
    it('holds the place of the avatar and of the name in the header while the room has not come', async () => {
      renderPane({ syncState: 'initial' })

      const header = await screen.findByTestId('pane-header')
      expect(within(header).getByTestId('header-skeleton-avatar')).toBeTruthy()
      expect(within(header).getByTestId('header-skeleton-title')).toBeTruthy()
    })

    it('holds the place of the avatar while the room is known by name but its view is late', async () => {
      renderPane({ room: channel(), info: anInfo(), isViewPending: true })

      const header = await screen.findByTestId('pane-header')
      expect(within(header).getByTestId('header-skeleton-avatar')).toBeTruthy()
    })

    it('draws no skeleton in the header once the room has come', async () => {
      renderPane({ room: channel(), info: anInfo() })

      await opened()
      const header = screen.getByTestId('pane-header')
      expect(within(header).queryByTestId('header-skeleton-avatar')).toBeNull()
      expect(within(header).queryByTestId('header-skeleton-title')).toBeNull()
    })

    it('shows the skeleton while the first sync runs, the composer under it', async () => {
      renderPane({ syncState: 'initial' })

      expect(await screen.findByTestId('chat-loading')).toBeTruthy()
      expect(screen.queryByTestId('empty-conversation')).toBeNull()
      // Today the composer is there before the room has come
      expect(composerField()).toBeTruthy()
    })

    it('keeps the search in the header on a phone, the « … » not ready yet', async () => {
      atWidth(PHONE)
      renderPane({ room: channel(), info: anInfo(), isViewPending: true })

      expect(await screen.findByTestId('chat-loading')).toBeTruthy()
      expect(screen.getByTestId('header-search')).toBeTruthy()
    })

    it('says something is wrong after 30 s, with a retry', async () => {
      jest.useFakeTimers()
      renderPane({ syncState: 'initial' })
      await act(() => jest.advanceTimersByTimeAsync(100))
      expect(screen.getByTestId('chat-loading')).toBeTruthy()

      await act(() => jest.advanceTimersByTimeAsync(30_000))

      const failed = screen.getByTestId('chat-loading-failed')
      expect(within(failed).getByRole('alert').textContent).toBe(
        'chat.loadingTooLong'
      )
      expect(
        within(failed).getByRole('button', { name: 'common.retry' })
      ).toBeTruthy()
      expect(screen.queryByTestId('chat-loading')).toBeNull()
    })

    it('calls a room that never comes unavailable, once the sync settled', async () => {
      jest.useFakeTimers()
      renderPane({})
      await act(() => jest.advanceTimersByTimeAsync(100))
      expect(screen.getByTestId('chat-loading')).toBeTruthy()
      expect(screen.queryByTestId('room-unavailable')).toBeNull()

      await act(() => jest.advanceTimersByTimeAsync(4000))

      expect(screen.getByTestId('room-unavailable')).toBeTruthy()
      expect(screen.queryByTestId('chat-loading')).toBeNull()
      expect(composerField()).toBeNull()
      expect(screen.queryByTestId('cannot-post')).toBeNull()
    })

    describe('the composer keeps its place under the skeleton', () => {
      /** Every composer field the page has drawn, away or there, in order. */
      function watchComposer(): { seen: () => string[] } {
        const seen: string[] = []
        const note = (): void => {
          const field = composerField()
          const state =
            field === null
              ? 'absent'
              : field.getAttribute('aria-disabled') === 'true'
                ? 'disabled'
                : 'enabled'
          if (seen[seen.length - 1] !== state) seen.push(state)
        }
        const observer = new MutationObserver(note)
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true
        })
        note()
        return { seen: () => seen }
      }

      it('is disabled, with its usual placeholder, while the room is awaited, and enabled when it comes', async () => {
        const pane = renderPane({
          room: channel(),
          info: anInfo(),
          isRoomLate: true,
          syncState: 'initial'
        })
        const composer = watchComposer()

        expect(await screen.findByTestId('chat-loading')).toBeTruthy()
        await pane.settled()
        expect(composerField()).not.toBeNull()
        expect(composerField()?.getAttribute('aria-disabled')).toBe('true')
        expect(screen.queryByTestId('cannot-post')).toBeNull()

        await pane.arrive()
        await opened()
        await waitFor(() => {
          expect(composerField()?.getAttribute('aria-disabled')).toBeNull()
        })
        // Never away between the first render and the room: no flash
        expect(composer.seen()).not.toContain('absent')
        expect(screen.queryByTestId('chat-loading')).toBeNull()
      })

      it('goes away once the room is really absent: settled, no composer (D166)', async () => {
        jest.useFakeTimers()
        renderPane({ isRoomLate: true })
        await act(() => jest.advanceTimersByTimeAsync(100))
        expect(screen.getByTestId('chat-loading')).toBeTruthy()
        expect(composerField()).not.toBeNull()
        expect(composerField()?.getAttribute('aria-disabled')).toBe('true')

        await act(() => jest.advanceTimersByTimeAsync(4000))

        expect(screen.getByTestId('room-unavailable')).toBeTruthy()
        expect(composerField()).toBeNull()
        expect(screen.queryByTestId('cannot-post')).toBeNull()
      })
    })

    it('previews a room the user is not in at once, without a wait', async () => {
      renderPane({ syncState: 'initial', isPublicOutside: true })

      expect(await screen.findByTestId('room-unavailable')).toBeTruthy()
      expect(screen.queryByTestId('chat-loading')).toBeNull()
      expect(
        screen.getByRole('heading', { level: 1, name: 'Outside' })
      ).toBeTruthy()
      // Outside: no composer, not even a disabled one (D166)
      expect(composerField()).toBeNull()
    })
  })

  describe('a space', () => {
    it('is no conversation: its card, no composer, no empty chat', async () => {
      renderPane({
        room: channel({ isSpace: true, name: 'Team' }),
        info: anInfo({ name: 'Team' })
      })

      await opened('Team')
      expect(await screen.findByTestId('space-open-info')).toBeTruthy()
      expect(composerField()).toBeNull()
      expect(screen.queryByTestId('cannot-post')).toBeNull()
      expect(screen.queryByTestId('empty-conversation')).toBeNull()
      expect(screen.queryByTestId('chat-loading')).toBeNull()
    })

    it.each<[string, boolean | undefined]>([
      ['space.public', true],
      ['space.private', false],
      ['space.private', undefined]
    ])(
      'says it is %s on its card, open to all: %s',
      async (kind, isOpenToAll) => {
        renderPane({
          room: channel({ isSpace: true, name: 'Team', isOpenToAll }),
          info: anInfo({ name: 'Team' })
        })

        await screen.findByTestId('space-open-info')
        // « Public · 3 members · 2 channels »: the dot stays with the item
        // before it, so that the line wraps between items (SpaceCard)
        expect(screen.getByText(`${kind} ·`)).toBeTruthy()
      }
    )

    it('takes no call', async () => {
      renderPane({
        room: channel({ isSpace: true, name: 'Team' }),
        info: anInfo({ name: 'Team' }),
        hasCalls: true
      })

      await opened('Team')
      await screen.findByTestId('space-open-info')
      expect(screen.queryByTestId('start-call')).toBeNull()
    })
  })

  describe('an empty conversation', () => {
    it('greets with what a new channel offers, where the user may post', async () => {
      renderPane({ room: channel(), info: anInfo() })

      const card = await screen.findByTestId('empty-conversation')
      expect(within(card).getByText('header.congrats')).toBeTruthy()
      expect(within(card).getByText('header.congratsMembers')).toBeTruthy()
      expect(within(card).getByText('header.congratsHistory')).toBeTruthy()
      expect(within(card).getByText('header.congratsAdmins')).toBeTruthy()
      expect(within(card).queryByText('header.congratsEncrypted')).toBeNull()
      expect(composerField()).toBeTruthy()
    })

    it('says an encrypted channel is encrypted', async () => {
      renderPane({
        room: channel({ isEncrypted: true }),
        info: anInfo(),
        memberIds: [ME]
      })

      const card = await screen.findByTestId('empty-conversation')
      expect(
        await within(card).findByText('header.congratsEncrypted')
      ).toBeTruthy()
    })

    it('says a direct chat in the clear is, and offers to encrypt it', async () => {
      renderPane({ ...DIRECT, permissions: OWNER })

      const card = await screen.findByTestId('empty-conversation')
      expect(within(card).getByText('header.congrats')).toBeTruthy()
      expect(within(card).getByText('header.congratsClear')).toBeTruthy()
      expect(within(card).getByText('header.congratsHistory')).toBeTruthy()
      expect(within(card).queryByText('header.congratsMembers')).toBeNull()
      expect(within(card).queryByText('header.congratsAdmins')).toBeNull()
      expect(await within(card).findByTestId('empty-encrypt')).toBeTruthy()
    })

    it('invites no reader to write in a read-only channel', async () => {
      renderPane({ room: channel({ postPowerLevel: 50 }), info: anInfo() })

      const card = await screen.findByTestId('empty-conversation')
      expect(await within(card).findByText('chat.noMessages')).toBeTruthy()
      expect(within(card).queryByText('header.congrats')).toBeNull()
    })

    it('hides the messages of a blocked person, not as a new chat', async () => {
      renderPane({ ...DIRECT, ignoredUsers: [PEER] })

      const card = await screen.findByTestId('empty-conversation')
      expect(await within(card).findByText('header.blockedEmpty')).toBeTruthy()
    })

    it('presents an empty broadcast channel to a follower', async () => {
      renderPane({
        room: channel({ kind: 'broadcast', postPowerLevel: 50 }),
        info: anInfo()
      })

      const card = await screen.findByTestId('empty-conversation')
      expect(
        within(card).getByText('chat.channelCreated {"name":"General"}')
      ).toBeTruthy()
      expect(within(card).getByText('chat.broadcastExplainer')).toBeTruthy()
      expect(screen.queryByTestId('invite-followers')).toBeNull()
      expect(screen.queryByTestId('empty-public-link')).toBeNull()
    })

    it('says when an empty broadcast channel was created', async () => {
      const createdAt = Date.UTC(2026, 9, 5)
      renderPane({
        room: channel({ kind: 'broadcast', postPowerLevel: 50, createdAt }),
        info: anInfo()
      })

      const card = await screen.findByTestId('empty-conversation')
      expect(within(card).getByText(formatShortDate(createdAt))).toBeTruthy()
    })

    it('greets a direct chat in the clear not in the list yet, before its permissions are read', async () => {
      renderPane({ info: directInfo, memberIds: [ME, PEER] })

      const card = await screen.findByTestId('empty-conversation')
      expect(within(card).getByText('header.congratsClear')).toBeTruthy()
      expect(within(card).queryByText('header.congratsEncrypted')).toBeNull()
    })

    it('lets whoever may invite invite the followers of an empty broadcast', async () => {
      renderPane({
        room: channel({ kind: 'broadcast', postPowerLevel: 50 }),
        info: anInfo(),
        permissions: OWNER
      })

      const invite = await screen.findByTestId('invite-followers')
      expect(invite.textContent).toBe('chat.inviteFollowers')
    })

    it('offers the link of the public page of an empty broadcast', async () => {
      renderPane({
        room: channel({
          kind: 'broadcast',
          postPowerLevel: 50,
          isWorldReadable: true,
          isOpenToAll: true,
          hasPublicPage: true,
          alias: '#news:test'
        }),
        info: anInfo(),
        publicPagesUrl: 'https://pages.test'
      })

      const link = await screen.findByTestId('empty-public-link')
      expect(link.textContent).toBe('chat.copyPublicLink')
    })

    it('presents an empty broadcast channel inside Twake Space too', async () => {
      renderPane(
        {
          room: channel({ kind: 'broadcast', postPowerLevel: 50 }),
          info: anInfo(),
          permissions: OWNER
        },
        { isEmbedded: true }
      )

      const card = await screen.findByTestId('empty-conversation')
      expect(
        within(card).getByText('chat.channelCreated {"name":"General"}')
      ).toBeTruthy()
      expect(await within(card).findByTestId('invite-followers')).toBeTruthy()
      expect(within(card).queryByText('chat.emptyEmbed')).toBeNull()
    })

    // D586: the card of an empty conversation goes under its room lines
    // Four values a row: a fourth parameter left out is taken for `done`
    it.each<[string, Seed, string, PaneProps]>([
      ['a new direct chat', DIRECT, 'header.congrats', {}],
      [
        'a new group',
        { room: channel({ name: 'Team' }), info: anInfo({ name: 'Team' }) },
        'header.congrats',
        {}
      ],
      [
        'a chat with a blocked person',
        { ...DIRECT, ignoredUsers: [PEER] },
        'header.blockedEmpty',
        {}
      ],
      [
        'a room the user may not post in',
        {
          room: channel({ name: 'Team', postPowerLevel: 50 }),
          info: anInfo({ name: 'Team' }),
          permissions: { ...NO_PERMISSIONS, ownPowerLevel: 0 }
        },
        'chat.noMessages',
        {}
      ],
      [
        'an empty broadcast channel',
        {
          room: channel({
            kind: 'broadcast',
            name: 'News',
            postPowerLevel: 50
          }),
          info: anInfo({ name: 'News' }),
          permissions: { ...NO_PERMISSIONS, ownPowerLevel: 100 }
        },
        'chat.channelCreated {"name":"News"}',
        {}
      ],
      [
        'a room inside Twake Space',
        { room: channel(), info: anInfo() },
        'chat.emptyEmbed',
        { isEmbedded: true }
      ]
    ])(
      'in %s, sits under the room lines, never over them',
      async (_case, seed, title, props) => {
        renderPane({ ...seed, events: ROOM_EVENTS }, props)

        const created = await screen.findByText(/^roomLine\.created/)
        const card = await screen.findByTestId('empty-conversation')
        expect(within(card).getByText(title)).toBeTruthy()
        // The lines are read first, the card comes after them
        const lines = screen.getAllByTestId('room-line')
        expect(lines.length).toBe(2)
        expect(lines[0]).toBe(created.closest('[data-testid="room-line"]'))
        expect(followsTheLines(card)).toBe(true)
        // In the flow of the conversation, not laid over it
        for (const box of boxesUpToTimeline(card)) {
          expect(getComputedStyle(box).position).not.toBe('absolute')
        }
      }
    )

    // D153 keeps the card of the assistant at the top of its room: where it
    // stands against the lines is an open question, not settled here
    it('in the room of the assistant, keeps the room lines readable, never laid over them', async () => {
      renderPane({ ...ASSISTANT_ROOM, events: ROOM_EVENTS })

      await screen.findByText(/^roomLine\.created/)
      const card = await screen.findByTestId('empty-conversation')
      expect(screen.getAllByTestId('room-line').length).toBe(2)
      for (const box of boxesUpToTimeline(card)) {
        expect(getComputedStyle(box).position).not.toBe('absolute')
      }
    })

    it('in an upgraded room, sits under the link to the older room', async () => {
      renderPane({
        room: channel(),
        info: anInfo({ predecessor: '!old:test' })
      })

      const link = await screen.findByTestId('room-predecessor')
      const card = await screen.findByTestId('empty-conversation')
      expect(
        link.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING
      ).not.toBe(0)
      for (const box of boxesUpToTimeline(card)) {
        expect(getComputedStyle(box).position).not.toBe('absolute')
      }
    })

    it('without any room line, still shows its card in the middle of the conversation', async () => {
      renderPane(DIRECT)

      const card = await screen.findByTestId('empty-conversation')
      expect(within(card).getByText('header.congrats')).toBeTruthy()
      expect(screen.queryAllByTestId('room-line')).toEqual([])
      // Centred over the whole empty conversation, as before
      expect(
        boxesUpToTimeline(card).some(
          box =>
            getComputedStyle(box).position === 'absolute' &&
            getComputedStyle(box).alignItems === 'center'
        )
      ).toBe(true)
    })
  })

  describe('the composer area', () => {
    it('has the composer where the user may post', async () => {
      renderPane({ room: channel(), info: anInfo(), messages: [aMessage()] })

      await opened()
      const field = await screen.findByRole('textbox', {
        name: 'chat.composer'
      })
      expect(field.getAttribute('aria-disabled')).toBeNull()
      expect(screen.queryByTestId('cannot-post')).toBeNull()
    })

    it('takes the caret when the room was picked to write in it (D509)', async () => {
      routerState.locationState = { compose: true }
      renderPane({ room: channel(), info: anInfo(), messages: [aMessage()] })

      await waitFor(() => {
        expect(document.activeElement).toBe(composerField())
      })
    })

    it('leaves the caret where it is when the room was only opened', async () => {
      const pane = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })

      await waitFor(() => {
        expect(composerField()).toBeTruthy()
      })
      await pane.settled()
      expect(document.activeElement).not.toBe(composerField())
    })

    it.each<[string, Partial<Room>, boolean]>([
      ['a room in the clear', {}, true],
      [
        'an encrypted room its owner opened to it',
        { isEncrypted: true, scribeOn: true },
        true
      ],
      ['an encrypted room', { isEncrypted: true }, false]
    ])('offers the Scribe in %s: %s (D215)', async (_, over, isOffered) => {
      const pane = renderPane({
        room: channel(over),
        info: anInfo(),
        messages: [aMessage()],
        hasScribe: true
      })
      typeInto(
        await screen.findByRole('textbox', { name: 'chat.composer' }),
        'a draft'
      )
      await pane.settled()

      expect(
        screen.queryByRole('button', { name: 'scribe.label' }) !== null
      ).toBe(isOffered)
    })

    it('keeps the composer disabled in a broadcast the user only reads', async () => {
      renderPane({
        room: channel({ kind: 'broadcast', postPowerLevel: 50 }),
        info: anInfo(),
        messages: [aMessage()]
      })

      const cannot = await screen.findByTestId('cannot-post')
      const field = within(cannot).getByRole('textbox', {
        name: 'chat.cannotPost'
      })
      expect(field.getAttribute('aria-disabled')).toBe('true')
      expect(composerField()).toBeNull()
    })

    it('says why the composer is disabled in a read-only channel', async () => {
      renderPane({
        room: channel({ postPowerLevel: 50 }),
        info: anInfo(),
        messages: [aMessage()]
      })

      const cannot = await screen.findByTestId('cannot-post')
      expect(
        within(cannot).getByRole('textbox', { name: 'chat.cannotPostAlone' })
      ).toBeTruthy()
    })

    it('points an upgraded room to the one that replaces it', async () => {
      renderPane({
        room: channel(),
        info: anInfo({ replacedBy: '!new:test' }),
        messages: [aMessage()]
      })

      expect(await screen.findByTestId('room-replaced')).toBeTruthy()
      expect(composerField()).toBeNull()
      expect(screen.queryByTestId('cannot-post')).toBeNull()
    })

    it('says the other person left a direct chat, in place of the composer', async () => {
      renderPane({
        room: direct(),
        info: directInfo,
        memberIds: [ME],
        messages: [aMessage({ senderId: ME, isOwn: true })]
      })

      expect(await screen.findByTestId('user-unavailable')).toBeTruthy()
      expect(composerField()).toBeNull()
    })

    it('shows the other person as a deactivated user in the header: a ghost and « Discussion with … »', async () => {
      renderPane({
        room: direct(),
        info: directInfo,
        memberIds: [ME],
        messages: [aMessage({ senderId: ME, isOwn: true })]
      })

      await screen.findByTestId('user-unavailable')
      const header = within(screen.getByTestId('pane-header'))
      expect(header.getByTestId('ghost-avatar')).toBeTruthy()
      expect(
        header.getByRole('heading', {
          level: 1,
          name: 'rooms.discussionWith {"name":"Peer"}'
        })
      ).toBeTruthy()
    })

    it('keeps the name and the avatar of a direct chat whose other person is here', async () => {
      renderPane(DIRECT)

      await opened('Peer')
      const header = within(screen.getByTestId('pane-header'))
      expect(header.queryByTestId('ghost-avatar')).toBeNull()
      expect(
        header.getByRole('heading', { level: 1, name: 'Peer' })
      ).toBeTruthy()
    })

    it('shows the problem of a message that could not be sent', async () => {
      const { repository } = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })
      repository.failSendingWith('request_failed')

      const field = await screen.findByRole('textbox', {
        name: 'chat.composer'
      })
      typeInto(field, 'lost words')
      fireEvent.click(await screen.findByTestId('composer-send'))

      const problem = await screen.findByTestId('composer-problem')
      expect(problem.textContent).toMatch(/^chat\.sendFailed/)
      fireEvent.click(within(problem).getByRole('button'))
      await waitFor(() => {
        expect(screen.queryByTestId('composer-problem')).toBeNull()
      })
    })

    describe('« is typing » for the others', () => {
      const typingSent = (repository: InMemoryChatRepository): boolean[] =>
        repository.typingNotices
          .filter(notice => notice.roomId === ROOM)
          .map(notice => notice.isTyping)

      it('tells the room while the user writes, and stops once the draft is emptied', async () => {
        const { repository } = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage()]
        })
        const field = await screen.findByRole('textbox', {
          name: 'chat.composer'
        })

        typeInto(field, 'hel')
        await waitFor(() => {
          expect(typingSent(repository).at(-1)).toBe(true)
        })
        typeInto(field, '  ')

        await waitFor(() => {
          expect(typingSent(repository).at(-1)).toBe(false)
        })
      })

      it('stops once the message is sent', async () => {
        const { repository } = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage()]
        })
        typeInto(
          await screen.findByRole('textbox', { name: 'chat.composer' }),
          'hello'
        )
        await waitFor(() => {
          expect(typingSent(repository).at(-1)).toBe(true)
        })

        fireEvent.click(await screen.findByTestId('composer-send'))

        await waitFor(() => {
          expect(repository.sentMessages.map(sent => sent.text)).toEqual([
            'hello'
          ])
        })
        expect(typingSent(repository).at(-1)).toBe(false)
      })

      it('stops when the user leaves the room', async () => {
        const { repository } = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage()]
        })
        typeInto(
          await screen.findByRole('textbox', { name: 'chat.composer' }),
          'hello'
        )
        await waitFor(() => {
          expect(typingSent(repository).at(-1)).toBe(true)
        })

        cleanup()

        await waitFor(() => {
          expect(typingSent(repository).at(-1)).toBe(false)
        })
      })
    })

    it('gives back an unknown « / » command to be corrected (D27)', async () => {
      const { repository } = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })
      const field = await screen.findByRole('textbox', {
        name: 'chat.composer'
      })

      typeInto(field, '/nope')
      fireEvent.click(await screen.findByTestId('composer-send'))

      expect(await screen.findByTestId('composer-problem')).toBeTruthy()
      await waitFor(() => {
        expect(
          screen.getByRole('textbox', { name: 'chat.composer' }).textContent
        ).toBe('/nope')
      })
      expect(repository.sentMessages).toEqual([])
    })

    it('says the room is not ready when a message goes out too early', async () => {
      const { repository } = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })
      repository.failSendingWith('room_not_ready')

      typeInto(
        await screen.findByRole('textbox', { name: 'chat.composer' }),
        'too soon'
      )
      fireEvent.click(await screen.findByTestId('composer-send'))

      expect((await screen.findByTestId('composer-problem')).textContent).toBe(
        'chat.notReady'
      )
    })
  })

  describe('a voice message', () => {
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'mediaDevices')
      Reflect.deleteProperty(globalThis, 'MediaRecorder')
    })

    it('shows the recording bar in place of the composer, and gives the composer back on cancel', async () => {
      class Recorder {
        static isTypeSupported = (): boolean => true
        mimeType = 'audio/webm'
        stream = { getTracks: (): unknown[] => [] }
        addEventListener = (): void => undefined
        start = (): void => undefined
        stop = (): void => undefined
      }
      Object.defineProperty(globalThis, 'MediaRecorder', {
        value: Recorder,
        configurable: true
      })
      Object.defineProperty(navigator, 'mediaDevices', {
        value: { getUserMedia: () => Promise.resolve({}) },
        configurable: true
      })
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()]
      })

      fireEvent.click(
        await screen.findByRole('button', { name: 'voice.record' })
      )

      const bar = await screen.findByTestId('voice-recorder')
      expect(composerField()).toBeNull()
      fireEvent.click(within(bar).getByTestId('voice-cancel'))
      await waitFor(() => {
        expect(screen.queryByTestId('voice-recorder')).toBeNull()
      })
      expect(composerField()).toBeTruthy()
    })
  })

  describe('« Unblock » of a direct message with a blocked person', () => {
    it('takes the place of the composer', async () => {
      renderPane({
        ...DIRECT,
        ignoredUsers: [PEER],
        messages: [aMessage({ senderId: ME, isOwn: true })]
      })

      const bar = await screen.findByTestId('unblock-bar')
      expect(within(bar).getByTestId('unblock-user')).toBeTruthy()
      expect(composerField()).toBeNull()
    })

    it('unblocks the person once the user confirms', async () => {
      const { repository } = renderPane({ ...DIRECT, ignoredUsers: [PEER] })

      fireEvent.click(
        await screen.findByRole('button', { name: 'header.unblockUser' })
      )
      const dialog = await screen.findByRole('dialog', { name: UNBLOCK_PEER })
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'header.unblock' })
      )

      await waitFor(() => {
        expect(repository.ignoredUsers).toEqual([])
      })
      // The bar goes: the person may be written to again
      await waitFor(() => {
        expect(
          screen.queryByRole('button', { name: 'header.unblockUser' })
        ).toBeNull()
      })
    })

    it('keeps the person blocked when the user closes the question', async () => {
      const { repository } = renderPane({ ...DIRECT, ignoredUsers: [PEER] })

      fireEvent.click(
        await screen.findByRole('button', { name: 'header.unblockUser' })
      )
      await screen.findByRole('dialog', { name: UNBLOCK_PEER })
      pressEscape()

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      expect(repository.ignoredUsers).toEqual([PEER])
      expect(
        screen.getByRole('button', { name: 'header.unblockUser' })
      ).toBeTruthy()
    })

    it('says when the person could not be unblocked', async () => {
      const { repository } = renderPane({ ...DIRECT, ignoredUsers: [PEER] })
      repository.failSendingWith('request_failed')

      fireEvent.click(
        await screen.findByRole('button', { name: 'header.unblockUser' })
      )
      const dialog = await screen.findByRole('dialog', { name: UNBLOCK_PEER })
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'header.unblock' })
      )

      expect((await screen.findByRole('alert')).textContent).toMatch(
        /^chat\.actionFailed/
      )
      expect(repository.ignoredUsers).toEqual([PEER])
      expect(
        screen.getByRole('button', { name: 'header.unblockUser' })
      ).toBeTruthy()
    })
  })

  describe('« Add to contacts » of a direct message with someone not in the book', () => {
    describe('on a phone', () => {
      beforeEach(() => {
        atWidth(PHONE)
      })

      it('offers it in the « … » menu of the header, with no banner', async () => {
        renderPane({ ...DIRECT, contacts: [] })

        const menu = await openHeaderMenu()
        expect(
          await within(menu).findByRole('menuitem', { name: ADD_PEER })
        ).toBeTruthy()
        // The book is known by now: the banner would be there
        expect(screen.queryByTestId('add-contact-banner')).toBeNull()
      })

      it('adds the person, says so, then no longer offers it', async () => {
        const { directory } = renderPane({ ...DIRECT, contacts: [] })

        const menu = await openHeaderMenu()
        fireEvent.click(
          await within(menu).findByRole('menuitem', { name: ADD_PEER })
        )

        await waitFor(async () => {
          expect(await directory.fetchOwnContacts()).toMatchObject([
            { userId: PEER, displayName: 'Peer' }
          ])
        })
        expect(
          (await screen.findByTestId('contact-added')).textContent
        ).toContain(PEER_ADDED)
        // Once the book has the person, the menu no longer offers it
        await waitFor(async () => {
          const reopened = await openHeaderMenu()
          expect(
            within(reopened).queryByRole('menuitem', { name: ADD_PEER })
          ).toBeNull()
        })
      })

      it('says when the person could not be added', async () => {
        const { directory } = renderPane({ ...DIRECT, contacts: [] })
        directory.saveContact = () =>
          Promise.resolve({ ok: false, error: 'request_failed' })

        const menu = await openHeaderMenu()
        fireEvent.click(
          await within(menu).findByRole('menuitem', { name: ADD_PEER })
        )

        expect(await screen.findByText(/^chat\.actionFailed/)).toBeTruthy()
        expect(await directory.fetchOwnContacts()).toEqual([])
      })

      it('shows no message before the user asks to add the person', async () => {
        const { settled } = renderPane({ ...DIRECT, contacts: [] })

        // Looked at with the menu closed: an open menu hides the rest
        await settled()
        expect(screen.queryByRole('alert')).toBeNull()
        const menu = await openHeaderMenu()
        expect(
          await within(menu).findByRole('menuitem', { name: ADD_PEER })
        ).toBeTruthy()
      })

      it('keeps saying it could not add the person until the user closes it', async () => {
        const { directory } = renderPane({ ...DIRECT, contacts: [] })
        directory.saveContact = () =>
          Promise.resolve({ ok: false, error: 'request_failed' })

        const menu = await openHeaderMenu()
        fireEvent.click(
          await within(menu).findByRole('menuitem', { name: ADD_PEER })
        )
        await screen.findByText(/^chat\.actionFailed/)
        // The menu closed, the message is all that is left on screen
        await waitFor(() => {
          expect(screen.queryByRole('menu')).toBeNull()
        })

        pressEscape()
        await waitFor(() => {
          expect(screen.queryByText(/^chat\.actionFailed/)).toBeNull()
        })
      })

      it('the error that the person could not be added stays, and its Close button closes it (D374, D636)', async () => {
        const { directory } = renderPane({ ...DIRECT, contacts: [] })
        directory.saveContact = () =>
          Promise.resolve({ ok: false, error: 'request_failed' })

        const menu = await openHeaderMenu()
        const item = await within(menu).findByRole('menuitem', {
          name: ADD_PEER
        })
        // The time of the toast is counted from here
        jest.useFakeTimers()
        fireEvent.click(item)
        const wait = async (ms: number): Promise<void> => {
          await act(async () => {
            await jest.advanceTimersByTimeAsync(ms)
          })
          await act(async () => {
            await jest.advanceTimersByTimeAsync(0)
          })
        }
        await wait(300)
        expect(screen.queryByText(/^chat\.actionFailed/)).not.toBe(null)
        await wait(60_000)
        expect(screen.queryByText(/^chat\.actionFailed/)).not.toBe(null)
        fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
        await wait(300)
        expect(screen.queryByText(/^chat\.actionFailed/)).toBeNull()
      })

      it('is not offered for someone already in the book', async () => {
        const { settled } = renderPane({
          ...DIRECT,
          contacts: [aContact(PEER, 'Peer', 'contact-peer')]
        })

        const menu = await openHeaderMenu()
        await settled()
        expect(
          within(menu).queryByRole('menuitem', { name: ADD_PEER })
        ).toBeNull()
        expect(screen.queryByTestId('add-contact-banner')).toBeNull()
      })

      it('is not offered without an address book', async () => {
        const { settled } = renderPane(DIRECT)

        const menu = await openHeaderMenu()
        await settled()
        expect(
          within(menu).queryByRole('menuitem', { name: ADD_PEER })
        ).toBeNull()
      })

      it('is not offered for a blocked person', async () => {
        const { settled } = renderPane({
          ...DIRECT,
          contacts: [],
          ignoredUsers: [PEER]
        })

        const menu = await openHeaderMenu()
        await settled(false)
        expect(
          within(menu).queryByRole('menuitem', { name: ADD_PEER })
        ).toBeNull()
      })

      it('is not offered in the room of the assistant', async () => {
        const { settled } = renderPane({ ...ASSISTANT_ROOM, contacts: [] })

        const menu = await openHeaderMenu()
        await settled(false)
        expect(
          within(menu).queryByRole('menuitem', {
            name: ADD_PEER
          })
        ).toBeNull()
      })
    })

    describe('on a large screen', () => {
      // The Contact info offers it there (InfoPanel.contactRow.spec.tsx), never
      // the conversation (asked by Clément, 2026-12-02)
      it.each([
        { who: 'someone outside the book', contacts: [] },
        {
          who: 'someone outside a book that holds another person',
          contacts: [aContact('@carol:test', 'Carol', 'c1')]
        },
        // Contact.contactId: absent for the people of the organisation, whom
        // the user never added themselves
        {
          who: 'someone of the organisation the user never added',
          contacts: [aContact(PEER, 'Peer')]
        },
        {
          who: 'someone already in the book',
          contacts: [aContact(PEER, 'Peer', 'contact-peer')]
        }
      ])('shows no banner and no menu item for $who', async ({ contacts }) => {
        const { settled } = renderPane({ ...DIRECT, contacts })

        const menu = await openHeaderMenu()
        // The pane alone has no reason left to read the book here: waits
        // for it only if it is read
        await settled(false)
        expect(screen.queryByTestId('add-contact-banner')).toBeNull()
        expect(
          within(menu).queryByRole('menuitem', { name: ADD_PEER })
        ).toBeNull()
      })
    })
  })

  describe('the head of the timeline', () => {
    // A first page that fills the timeline: no older page loads by itself
    beforeEach(() => {
      jest
        .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
        .mockReturnValue(1000)
      jest
        .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
        .mockReturnValue(400)
    })
    afterEach(() => {
      jest.restoreAllMocks()
    })

    it('loads older messages on request', async () => {
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage({ id: '$2', sentAt: 2 })],
        olderPages: [[aMessage({ id: '$1', sentAt: 1, text: 'old one' })]]
      })

      fireEvent.click(await screen.findByRole('button', { name: 'chat.older' }))

      expect(await screen.findByText('old one')).toBeTruthy()
    })

    it('links an upgraded room to the history of the room it continues', async () => {
      renderPane({
        room: channel(),
        info: anInfo({ predecessor: '!old:test' }),
        messages: [aMessage()]
      })

      const link = await screen.findByTestId('room-predecessor')
      expect(within(link).getByText('chat.continuesOlder')).toBeTruthy()
      fireEvent.click(
        within(link).getByRole('button', { name: 'chat.openPredecessor' })
      )
      expect(routerState.navigations).toEqual([
        `/rooms/${encodeURIComponent('!old:test')}`
      ])
    })

    it('offers no older messages once the whole history is read', async () => {
      const pane = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage({ text: 'all there is' })]
      })

      expect(await screen.findByText('all there is')).toBeTruthy()
      await pane.settled()
      expect(screen.queryByRole('button', { name: 'chat.older' })).toBeNull()
    })

    describe('a reader gone up from the latest messages', () => {
      const scrollUp = (): void => {
        const timeline = screen.getByRole('log', { name: 'chat.timeline' })
        timeline.scrollTop = 0
        fireEvent.scroll(timeline)
      }

      it('has no way down while at the latest', async () => {
        const pane = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage({ text: 'latest' })]
        })

        expect(await screen.findByText('latest')).toBeTruthy()
        await pane.settled()
        expect(
          screen.queryByRole('button', { name: 'chat.jumpToLatest' })
        ).toBeNull()
      })

      it('offers to go back down to the latest', async () => {
        const { analytics } = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage({ text: 'latest' })]
        })
        await screen.findByText('latest')

        scrollUp()
        fireEvent.click(
          await screen.findByRole('button', { name: 'chat.jumpToLatest' })
        )

        expect(analytics.events).toContainEqual({
          name: 'latest_messages_shown',
          roomId: ROOM,
          count: 0,
          input: 'pointer'
        })
      })
    })

    it('has no older history to show while older messages remain', async () => {
      renderPane({
        room: channel(),
        info: anInfo({ predecessor: '!old:test' }),
        messages: [aMessage({ id: '$2', sentAt: 2 })],
        olderPages: [[aMessage({ id: '$1', sentAt: 1 })]]
      })

      expect(
        await screen.findByRole('button', { name: 'chat.older' })
      ).toBeTruthy()
      expect(screen.queryByTestId('room-predecessor')).toBeNull()
    })

    it('says the history before a Delete chat is hidden', async () => {
      const before = Date.UTC(2026, 0, 15)
      renderPane({
        room: channel(),
        info: anInfo(),
        deletedBefore: before,
        messages: [aMessage({ id: '$2', sentAt: before + 1000, text: 'back' })]
      })

      const notice = await screen.findByTestId('chat-deleted-before')
      expect(notice.textContent).toBe(
        'chat.deletedBefore {"date":"January 15, 2026"}'
      )
    })
  })

  describe('the bar of a search of the room', () => {
    const matches = { query: 'cat', messageIds: ['$3', '$2', '$1'] }
    const messages = [
      aMessage({ id: '$1', sentAt: 1 }),
      aMessage({ id: '$2', sentAt: 2 }),
      aMessage({ id: '$3', sentAt: 3 })
    ]

    it('counts the messages found before one is shown', async () => {
      renderPane({ room: channel(), info: anInfo(), messages })
      await opened()

      act(() => {
        setRoomSearchMatches(ME, ROOM, matches)
      })

      expect(screen.getByTestId('search-match-position').textContent).toBe(
        'chat.searchCount {"smart_count":3}'
      )
    })

    it('goes from the message shown to the older and the newer', async () => {
      routerState.address = 'q=cat&event=%242'
      setRoomSearchMatches(ME, ROOM, matches)
      renderPane(
        { room: channel(), info: anInfo(), messages },
        { focusEventId: '$2' }
      )
      await opened()

      expect(screen.getByTestId('search-match-position').textContent).toBe(
        'chat.searchPosition {"index":2,"count":3}'
      )
      fireEvent.click(screen.getByTestId('search-match-older'))
      expect(routerState.addressWrites.at(-1)).toBe('q=cat&event=%241')
      fireEvent.click(screen.getByTestId('search-match-newer'))
      expect(routerState.addressWrites.at(-1)).toBe('q=cat&event=%243')
    })

    it('has no newer message past the newest found', async () => {
      routerState.address = 'q=cat&event=%243'
      setRoomSearchMatches(ME, ROOM, matches)
      renderPane(
        { room: channel(), info: anInfo(), messages },
        { focusEventId: '$3' }
      )
      await opened()

      expect(
        screen.getByTestId('search-match-newer').hasAttribute('disabled')
      ).toBe(true)
      expect(
        screen.getByTestId('search-match-older').hasAttribute('disabled')
      ).toBe(false)
    })

    describe('the match the bar points at, after about two seconds (#1203)', () => {
      beforeEach(() => {
        jest.useFakeTimers({ advanceTimers: true })
      })
      afterEach(() => {
        jest.useRealTimers()
      })
      const found = [
        aMessage({ id: '$1', text: 'first hit', sentAt: 1 }),
        aMessage({ id: '$2', text: 'second hit', sentAt: 2 }),
        aMessage({ id: '$3', text: 'third hit', sentAt: 3 })
      ]
      const isMarked = (text: string): boolean =>
        screen
          .getByText(text)
          .closest('[data-message]')
          ?.hasAttribute('data-highlighted') === true
      const after = async (ms: number): Promise<void> => {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(ms)
        })
      }

      it('stays highlighted while the bar points at it', async () => {
        routerState.address = 'q=cat&event=%242'
        setRoomSearchMatches(ME, ROOM, matches)
        renderPane(
          { room: channel(), info: anInfo(), messages: found },
          { focusEventId: '$2' }
        )
        await screen.findByText('second hit')
        expect(isMarked('second hit')).toBe(true)

        await after(2600)

        expect(screen.getByTestId('search-match-bar')).toBeTruthy()
        expect(isMarked('second hit')).toBe(true)
      })

      it('moves to the next match, which stays highlighted too', async () => {
        routerState.address = 'q=cat&event=%242'
        setRoomSearchMatches(ME, ROOM, matches)
        const pane = renderPane(
          { room: channel(), info: anInfo(), messages: found },
          { focusEventId: '$2' }
        )
        await screen.findByText('second hit')
        await after(2600)

        fireEvent.click(screen.getByTestId('search-match-newer'))
        pane.follow('$3')
        await after(2600)

        expect(isMarked('third hit')).toBe(true)
        expect(isMarked('second hit')).toBe(false)
      })
    })

    it('ends the search on close', async () => {
      routerState.address = 'q=cat&event=%242'
      setRoomSearchMatches(ME, ROOM, matches)
      renderPane(
        { room: channel(), info: anInfo(), messages },
        { focusEventId: '$2' }
      )
      await opened()

      fireEvent.click(screen.getByTestId('search-match-close'))

      expect(screen.queryByTestId('search-match-bar')).toBeNull()
      expect(routerState.addressWrites.at(-1)).toBe('')
    })
  })

  describe('the assistant of the user', () => {
    const encryptedChannel = channel({ isEncrypted: true })

    it('is offered to the owner of an encrypted room', async () => {
      renderPane({
        room: encryptedChannel,
        info: anInfo(),
        messages: [aMessage()],
        permissions: OWNER,
        memberIds: [ME, PEER],
        bot: BOT
      })

      const invite = await screen.findByTestId('header-invite-assistant')
      expect(invite.hasAttribute('disabled')).toBe(false)
      expect(screen.queryByTestId('header-assistant-pending')).toBeNull()
      // Warned first (D128)
      fireEvent.click(invite)
      expect(await screen.findByTestId('assistant-privacy-invite')).toBeTruthy()
    })

    it('waits, disabled, while the others have not accepted it', async () => {
      const consent: AssistantConsent = {
        requests: [{ assistantId: BOT.userId, requesterId: ME, at: 1 }],
        answers: []
      }
      renderPane({
        room: encryptedChannel,
        info: anInfo({ assistantConsent: consent }),
        messages: [aMessage()],
        permissions: OWNER,
        memberIds: [ME, PEER],
        bot: BOT
      })

      const pending = await screen.findByTestId('header-assistant-pending')
      expect(pending.hasAttribute('disabled')).toBe(true)
      expect(screen.queryByTestId('header-invite-assistant')).toBeNull()
    })

    it('is not offered in a room in the clear', async () => {
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage()],
        permissions: OWNER,
        memberIds: [ME, PEER],
        bot: BOT
      })

      await opened()
      await screen.findByTestId('header-more')
      expect(screen.queryByTestId('header-invite-assistant')).toBeNull()
      expect(screen.queryByTestId('header-assistant-pending')).toBeNull()
    })
  })

  describe('the message a link leads to', () => {
    // jsdom has no pointer events: a press is a mouse event of that name
    const hadPointerEvent = 'PointerEvent' in window
    beforeAll(() => {
      if (!hadPointerEvent) {
        Object.assign(window, { PointerEvent: class extends MouseEvent {} })
      }
    })
    afterAll(() => {
      if (!hadPointerEvent) Reflect.deleteProperty(window, 'PointerEvent')
    })

    const linked = aMessage({ id: '$2', text: 'the linked one', sentAt: 2 })
    const seed: Seed = {
      room: channel(),
      info: anInfo(),
      messages: [aMessage({ id: '$1', sentAt: 1 }), linked]
    }
    /** The bubble of the linked message shows highlighted. */
    const isHighlighted = async (): Promise<boolean> =>
      (await screen.findByText('the linked one'))
        .closest('[data-message]')
        ?.hasAttribute('data-highlighted') === true

    it('is highlighted', async () => {
      renderPane(seed, { focusEventId: '$2' })

      expect(await isHighlighted()).toBe(true)
    })

    it('is not highlighted without a link', async () => {
      renderPane(seed)

      expect(await isHighlighted()).toBe(false)
    })

    it('stays highlighted once the link has left the address', async () => {
      const pane = renderPane(seed, { focusEventId: '$2' })
      await isHighlighted()

      pane.follow(null)

      expect(await isHighlighted()).toBe(true)
    })

    it('is no longer highlighted after the next press in the conversation', async () => {
      renderPane(seed, { focusEventId: '$2' })
      await isHighlighted()

      fireEvent.pointerDown(screen.getByRole('log', { name: 'chat.timeline' }))

      await waitFor(async () => {
        expect(await isHighlighted()).toBe(false)
      })
    })

    it('is no longer highlighted after a press, the link gone from the address', async () => {
      const pane = renderPane(seed, { focusEventId: '$2' })
      await isHighlighted()
      pane.follow(null)

      fireEvent.pointerDown(screen.getByRole('log', { name: 'chat.timeline' }))

      await waitFor(async () => {
        expect(await isHighlighted()).toBe(false)
      })
    })

    describe('after about two seconds (#1203)', () => {
      beforeEach(() => {
        jest.useFakeTimers({ advanceTimers: true })
      })
      afterEach(() => {
        jest.useRealTimers()
      })
      const after = async (ms: number): Promise<void> => {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(ms)
        })
      }

      it('is still highlighted before two seconds', async () => {
        renderPane(seed, { focusEventId: '$2' })
        expect(await isHighlighted()).toBe(true)

        await after(1500)

        expect(await isHighlighted()).toBe(true)
      })

      it('is no longer highlighted after two seconds, the link still in the address', async () => {
        renderPane(seed, { focusEventId: '$2' })
        expect(await isHighlighted()).toBe(true)

        await after(2600)

        expect(await isHighlighted()).toBe(false)
      })

      it('is no longer highlighted after two seconds, the link gone from the address', async () => {
        const pane = renderPane(seed, { focusEventId: '$2' })
        expect(await isHighlighted()).toBe(true)
        pane.follow(null)

        await after(2600)

        expect(await isHighlighted()).toBe(false)
      })
    })

    it('is highlighted again when a new link leads to it', async () => {
      const pane = renderPane(seed, { focusEventId: '$2' })
      await isHighlighted()
      fireEvent.pointerDown(screen.getByRole('log', { name: 'chat.timeline' }))
      pane.follow(null)

      pane.follow('$2')

      expect(await isHighlighted()).toBe(true)
    })
  })

  describe('what a screen reader hears', () => {
    /** What the live regions of the pane say now. */
    const heard = (): string =>
      screen
        .getAllByRole('status')
        .map(region => region.textContent)
        .join('')

    const first = aMessage({ id: '$1', text: 'hello', sentAt: 1 })
    const news = aMessage({
      id: '$2',
      senderName: 'Peer',
      text: 'are you there',
      sentAt: 2
    })

    async function openedOn(messages: readonly Message[]): Promise<Pane> {
      const pane = renderPane({ room: channel(), info: anInfo(), messages })
      await opened()
      await pane.settled()
      return pane
    }

    it('hears nothing of the room as it opens', async () => {
      await openedOn([first])

      expect(await screen.findByText('hello')).toBeTruthy()
      expect(heard()).toBe('')
    })

    it('hears nothing of the history that comes after the room showed empty', async () => {
      const pane = renderPane({
        room: channel(),
        info: anInfo(),
        isTimelinePending: true
      })
      await opened()
      expect(screen.queryByText('hello')).toBeNull()

      await pane.receive([first, news])

      expect(await screen.findByText('are you there')).toBeTruthy()
      await pane.settled()
      expect(heard()).toBe('')
    })

    describe('a room whose view comes after it showed', () => {
      const history = aMessage({
        id: '$1',
        senderName: 'Peer',
        text: 'hello',
        sentAt: 1
      })

      /** The user is now in the room: its view comes, with its history. */
      async function viewComes(pane: Pane): Promise<void> {
        pane.repository.fetchRoomInfo = () => Promise.resolve(anInfo())
        await pane.receive([history])
        expect(await screen.findByText('hello')).toBeTruthy()
        await pane.settled()
      }

      it('hears nothing of the history of a public room the user joins from its preview', async () => {
        const pane = renderPane({ isPublicOutside: true, messages: [history] })
        expect(await screen.findByTestId('room-unavailable')).toBeTruthy()
        await pane.settled()

        await viewComes(pane)

        expect(heard()).toBe('')
        await pane.receive([history, news])
        await waitFor(() => {
          expect(heard()).toBe('Peer: are you there')
        })
      })

      it('hears nothing of the history of a room that came after the sync settled without it', async () => {
        jest.useFakeTimers()
        let pane: Pane
        try {
          pane = renderPane({ messages: [history] })
          await act(() => jest.advanceTimersByTimeAsync(4100))
          expect(screen.getByTestId('room-unavailable')).toBeTruthy()
        } finally {
          jest.useRealTimers()
        }

        await viewComes(pane)

        expect(heard()).toBe('')
        await pane.receive([history, news])
        await waitFor(() => {
          expect(heard()).toBe('Peer: are you there')
        })
      })
    })

    it('hears a new message of someone else, with its author', async () => {
      const pane = await openedOn([first])

      await pane.receive([first, news])

      await waitFor(() => {
        expect(heard()).toBe('Peer: are you there')
      })
    })

    it('hears the first message of a room that opened empty', async () => {
      const pane = await openedOn([])

      // Sent after the room opened (D595)
      await pane.receive([{ ...news, sentAt: Date.now() }])

      await waitFor(() => {
        expect(heard()).toBe('Peer: are you there')
      })
    })

    it('hears nothing of the history that comes after the room showed empty, its view read', async () => {
      const pane = await openedOn([])
      expect(await screen.findByTestId('empty-conversation')).toBeTruthy()
      const openedAt = Date.now()
      const history = [
        aMessage({
          id: '$old',
          senderName: 'Peer',
          text: 'last week',
          sentAt: openedAt - 7 * 24 * 60 * 60_000
        }),
        aMessage({
          id: '$older',
          senderName: 'Peer',
          text: 'a while ago',
          sentAt: openedAt - 10 * 60_000
        })
      ]

      // The history of the room comes late, by its own subscription
      await pane.receive(history)

      expect(await screen.findByText('a while ago')).toBeTruthy()
      await pane.settled()
      expect(heard()).toBe('')

      await pane.receive([...history, { ...news, sentAt: Date.now() }])

      await waitFor(() => {
        expect(heard()).toBe('Peer: are you there')
      })
    })

    it('hears nothing of a message of the user', async () => {
      const pane = await openedOn([first])

      await pane.receive([first, { ...news, isOwn: true, senderId: ME }])

      expect(await screen.findByText('are you there')).toBeTruthy()
      expect(heard()).toBe('')
    })

    it('hears nothing new when the last message is read again', async () => {
      const pane = await openedOn([first])
      await pane.receive([first, news])
      await waitFor(() => {
        expect(heard()).toBe('Peer: are you there')
      })

      await pane.receive([first, { ...news, isEdited: true }])

      await pane.settled()
      expect(heard()).toBe('Peer: are you there')
    })

    it('no longer exposes a last message once it is deleted', async () => {
      const pane = await openedOn([first])
      await pane.receive([first, news])
      await waitFor(() => {
        expect(heard()).toBe('Peer: are you there')
      })

      await pane.receive([first, { ...news, notice: 'deleted' }])

      await waitFor(() => {
        expect(heard()).toBe('')
      })
    })

    describe('loading older messages', () => {
      // A first page that fills the timeline: no older page loads by itself
      beforeEach(() => {
        jest
          .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
          .mockReturnValue(1000)
        jest
          .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
          .mockReturnValue(400)
      })
      afterEach(() => {
        jest.restoreAllMocks()
      })

      it('hears nothing of a page of older ones', async () => {
        renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage({ id: '$2', sentAt: 2 })],
          olderPages: [[aMessage({ id: '$1', sentAt: 1, text: 'old one' })]]
        })

        fireEvent.click(
          await screen.findByRole('button', { name: 'chat.older' })
        )

        expect(await screen.findByText('old one')).toBeTruthy()
        expect(heard()).toBe('')
      })
    })
  })

  // A pin or a link far back shows at once, by a jump to it, never by
  // paging the latest messages back to it (Clément, 2026-11-06)
  describe('a message far back', () => {
    /** Twelve pages of one message above the latest: out of reach of ten. */
    const PAGES = 12
    const pages = Array.from({ length: PAGES }, (_, page) => [
      aMessage({
        id: `$p${String(page)}`,
        sentAt: page + 1,
        text: `page ${String(page)}`
      })
    ])
    const LATEST = aMessage({ id: '$latest', sentAt: 100, text: 'latest' })

    // A list that fills the timeline: no page loads by itself
    beforeEach(() => {
      jest
        .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
        .mockReturnValue(1000)
      jest
        .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
        .mockReturnValue(400)
    })
    afterEach(() => {
      jest.restoreAllMocks()
    })
    // The wheel of the reader is told apart from a pointer: jsdom has none
    const hadPointerEvent = 'PointerEvent' in globalThis
    beforeAll(() => {
      if (!hadPointerEvent) {
        Object.assign(globalThis, { PointerEvent: class extends MouseEvent {} })
      }
    })
    afterAll(() => {
      if (!hadPointerEvent) Reflect.deleteProperty(globalThis, 'PointerEvent')
    })

    /**
     * The room open at its latest message, then a link to `messageId`;
     * `older`: the pages of history read back since the link.
     */
    async function jumpTo(
      messageId: string
    ): Promise<{ pane: Pane; older: jest.SpyInstance }> {
      const pane = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [LATEST],
        olderPages: pages
      })
      await screen.findByText('latest')
      await pane.settled()
      const older = jest.spyOn(pane.repository, 'saveOlderMessages')
      pane.follow(messageId)
      return { pane, older }
    }

    /** The reader scrolls the timeline down to its bottom. */
    const scrollDown = (): void => {
      const timeline = screen.getByRole('log', { name: 'chat.timeline' })
      timeline.scrollTop = 600
      fireEvent.wheel(timeline)
      fireEvent.scroll(timeline)
    }

    it('shows a message far back at once, in the middle of the timeline', async () => {
      const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
      const { older } = await jumpTo('$p0')

      expect(await screen.findByText('page 0')).toBeTruthy()
      await waitFor(() => {
        expect(
          shown.mock.contexts.some(
            element => (element as Element).id === 'message-$p0'
          )
        ).toBe(true)
      })
      expect(shown).toHaveBeenCalledWith({ block: 'center' })
      // Not one page of the latest read back to it
      expect(older.mock.calls.length).toBeLessThanOrEqual(1)
    })

    it('offers the way down to the latest while a message far back is shown', async () => {
      await jumpTo('$p0')
      await screen.findByText('page 0')

      expect(
        await screen.findByRole('button', { name: 'chat.jumpToLatest' })
      ).toBeTruthy()
      expect(screen.queryByText('latest')).toBeNull()
    })

    it('goes back to the latest messages from a message far back', async () => {
      await jumpTo('$p0')
      await screen.findByText('page 0')

      fireEvent.click(
        await screen.findByRole('button', { name: 'chat.jumpToLatest' })
      )

      expect(await screen.findByText('latest')).toBeTruthy()
      await waitFor(() => {
        expect(screen.queryByText('page 0')).toBeNull()
      })
    })

    it('brings the messages below a message far back as the reader scrolls down', async () => {
      await jumpTo('$p0')
      await screen.findByText('page 0')

      scrollDown()

      expect(await screen.findByText('page 1')).toBeTruthy()
    })

    it('leaves the reader where they were when the page below a message far back comes', async () => {
      const { pane } = await jumpTo('$p0')
      await screen.findByText('page 0')
      await pane.settled()

      scrollDown()

      expect(await screen.findByText('page 1')).toBeTruthy()
      await pane.settled()
      // Not carried down to the new end, which would ask for the next page
      const timeline = screen.getByRole('log', { name: 'chat.timeline' })
      expect(timeline.scrollTop).toBe(600)
    })

    it('meets the latest messages scrolling down, and no longer offers the way down', async () => {
      const { pane } = await jumpTo(`$p${String(PAGES - 1)}`)
      await screen.findByText(`page ${String(PAGES - 1)}`)

      scrollDown()

      expect(await screen.findByText('latest')).toBeTruthy()
      await pane.settled()
      scrollDown()
      await waitFor(() => {
        expect(
          screen.queryByRole('button', { name: 'chat.jumpToLatest' })
        ).toBeNull()
      })
      expect(screen.getByText(`page ${String(PAGES - 1)}`)).toBeTruthy()
    })

    it('stays on the latest messages for a message it cannot find', async () => {
      const { pane, older } = await jumpTo('$gone')

      await pane.settled()

      expect(screen.getByText('latest')).toBeTruthy()
      expect(older).not.toHaveBeenCalled()
      expect(
        screen.queryByRole('button', { name: 'chat.jumpToLatest' })
      ).toBeNull()
    })
  })
})

// The toasts of the messages (D374, D636): « Link copied » goes after the one
// duration of a toast without action; a link to copy by hand stays until
// closed, with a way to close it
describe('the toasts of the messages', () => {
  const writeText = jest.fn()

  // jsdom lays nothing out
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = (): void => undefined
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
    Element.prototype.scrollIntoView = () => undefined
  })

  async function wait(ms: number): Promise<void> {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms)
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0)
    })
  }

  async function copyLink(): Promise<void> {
    Object.assign(navigator, { clipboard: { writeText } })
    atWidth(DESKTOP)
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [aMessage({ id: '$1', text: 'hello there' })]
    })
    await screen.findByText('hello there')
    hoverOn(await screen.findByTestId('message'))
    fireEvent.click(await screen.findByTestId('message-more'))
    const item = await screen.findByTestId('message-copy-link')
    // The time of the toast is counted from here
    jest.useFakeTimers()
    fireEvent.click(item)
    await wait(300)
  }

  afterEach(() => {
    jest.useRealTimers()
    writeText.mockReset()
  })

  it('a copied link says so, and goes after the one duration of a toast without action', async () => {
    writeText.mockResolvedValue(undefined)
    await copyLink()
    expect(screen.queryByText('chat.linkCopied')).not.toBe(null)
    await wait(3200)
    expect(screen.queryByText('chat.linkCopied')).not.toBe(null)
    await wait(1000)
    expect(screen.queryByText('chat.linkCopied')).toBe(null)
  })

  it('a link the browser would not copy is shown to copy by hand, until closed', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    await copyLink()
    expect(screen.queryByText(/^chat\.linkToCopy/)).not.toBe(null)
    await wait(60_000)
    expect(screen.queryByText(/^chat\.linkToCopy/)).not.toBe(null)
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    await wait(300)
    expect(screen.queryByText(/^chat\.linkToCopy/)).toBe(null)
  })
})
