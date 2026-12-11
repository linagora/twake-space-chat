/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { type Message } from '@/domain/message'
import { routerState } from '@/test/chatPaneMocks'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  type Seed,
  type Pane,
  ROOM_EVENTS,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'
import { type InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import {
  PAGE,
  held,
  bubbles,
  shows,
  earlierButton,
  renderHolding,
  openHolding,
  setUpHeldMessages
} from '@/test/heldMessages'

/*
 * The conversation pane, going to a message in a room with many messages held
 * in memory: split out of ChatPane.spec.tsx, which ran too long for one worker
 * of the CI.
 */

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

  // During a call, people write in its channel while the user is away: each
  // return to it mounted every message held since the page loaded, slower
  // and slower until a reload (2026-11-09). A room opens on its latest page,
  // as after a reload, and shows more from memory as the reader goes up
  describe('a room with many messages held in memory', () => {
    setUpHeldMessages()

    // Every way to a message still reaches it (Clément, 2026-11-09): the
    // window widens to it from memory, and only what memory lacks is asked
    // to the server
    describe('every way to a message', () => {
      const DAY = 24 * 60 * 60 * 1000
      // Noon: each message on a day of its own
      const FIRST_DAY = Date.UTC(2026, 0, 1, 12)
      // Tens of server pages, each one rendering every bubble while the
      // bug is there
      const SLOWER = 120_000
      /** `count` messages of Peer from `from` on, one a day. */
      const daily = (count: number, from = 0): Message[] =>
        held(count, from).map((message, offset) => ({
          ...message,
          sentAt: FIRST_DAY + (from + offset) * DAY
        }))
      /** Pages of `size` messages from `from` on, oldest first, as the server keeps them. */
      const serverPages = (
        pages: number,
        size: number,
        from = 0
      ): Message[][] =>
        Array.from({ length: pages }, (_, page) =>
          daily(size, from + page * size)
        )
      /** « Go to a date » (`?date=`): the day of the message `index`. */
      const dayOf = (index: number): string =>
        new Date(FIRST_DAY + index * DAY).toISOString().slice(0, 10)
      /**
       * The room opened on `?date=`, its pages of the server counted from
       * the start; once it found its message, the address links to it, and
       * RoomsScreen hands the link to the pane.
       */
      async function goToDate(
        seed: Seed,
        date: string,
        prepare: (repository: InMemoryChatRepository) => void = () => undefined
      ): Promise<{ pane: Pane; older: jest.SpyInstance; eventId: string }> {
        routerState.address = `date=${date}`
        const pane = renderHolding({ events: ROOM_EVENTS, ...seed })
        prepare(pane.repository)
        const older = jest.spyOn(pane.repository, 'saveOlderMessages')
        const eventId = await waitFor(
          () => {
            const found = routerState.addressWrites
              .map(write => new URLSearchParams(write).get('event'))
              .find(id => id !== null)
            expect(found).toBeTruthy()
            return found ?? ''
          },
          { timeout: SLOWER }
        )
        routerState.address = `event=${eventId}`
        pane.follow(eventId)
        return { pane, older, eventId }
      }
      /** The message was scrolled to, as a link does. */
      const scrolledTo = (shown: jest.SpyInstance, id: string): boolean =>
        shown.mock.contexts.some(
          element => (element as Element).id === `message-${id}`
        )
      /** The views read around a message far back (D605). */
      const anchoredReads = (read: jest.SpyInstance): unknown[] =>
        read.mock.calls
          .map(call => (call as unknown[])[1])
          .filter(anchor => anchor !== undefined)

      it(
        '« Jump to the beginning » shows the first message, held in memory, without the server',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
          const { pane, older } = await goToDate(
            { messages: daily(200) },
            '1970-01-01'
          )

          expect(await screen.findByText('m0')).toBeTruthy()
          await pane.settled()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m0')).toBe(true)
          })
          // The start of the room: its creation shows above it
          expect(screen.getByText(/^roomLine\.created/)).toBeTruthy()
          expect(older).not.toHaveBeenCalled()
        },
        SLOWER
      )

      // Bug measured on chat-ng (a room of ~97 000 px of history, 2026-11-12):
      // 30 events a page in series, ~35 s with no sign, 1.5 GB of heap. The
      // server knows the first event of a room with one /messages?dir=f
      it(
        '« Jump to the beginning » of a long room asks the server once for the first message, not once a page, and ends on it',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
          // 40 pages of 10 on the server, the latest 120 held
          let asked: jest.SpyInstance | undefined
          const { pane, older, eventId } = await goToDate(
            { messages: daily(120, 400), olderPages: serverPages(40, 10) },
            '1970-01-01',
            repository => {
              asked = jest.spyOn(repository, 'fetchFirstMessageId')
            }
          )

          expect(eventId).toBe('$m0')
          expect(await screen.findByText('m0')).toBeTruthy()
          await pane.settled()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m0')).toBe(true)
          })
          // No page read back at all: the server named the first message
          expect(older).not.toHaveBeenCalled()
          expect(asked).toHaveBeenCalledTimes(1)
          expect(screen.getByText(/^roomLine\.created/)).toBeTruthy()
          expect(earlierButton()).toBeNull()
        },
        SLOWER
      )

      it(
        '« Jump to the beginning » reads no view far back when the first message is held already',
        async () => {
          const reads: jest.SpyInstance[] = []
          // The beginning is reached through ?event= (#1646): the pane names
          // the first message, the router follows it, then m0 shows
          const { pane, older } = await goToDate(
            { messages: daily(200) },
            '1970-01-01',
            repository => {
              reads.push(jest.spyOn(repository, 'fetchRoomMessages'))
            }
          )

          expect(await screen.findByText('m0')).toBeTruthy()
          await pane.settled()

          expect(older).not.toHaveBeenCalled()
          expect(reads.flatMap(anchoredReads)).toEqual([])
        },
        SLOWER
      )

      it(
        'a page of the server that fails stops « Go to a date » with an error toast, not a loop',
        async () => {
          routerState.address = `date=${dayOf(2)}`
          const pane = renderHolding({
            events: ROOM_EVENTS,
            messages: daily(120, 42),
            olderPages: serverPages(21, 2)
          })
          const older = jest
            .spyOn(pane.repository, 'saveOlderMessages')
            .mockResolvedValue({ ok: false, error: 'request_failed' })

          expect(await screen.findByRole('alert')).toBeTruthy()
          await pane.settled()
          await pane.settled()

          expect(older).toHaveBeenCalledTimes(1)
        },
        SLOWER
      )

      it(
        '« Jump to the beginning » that cannot ask the server for the first message says so in a toast, leaves the date and does not try again',
        async () => {
          routerState.address = 'date=1970-01-01'
          const pane = renderHolding({
            events: ROOM_EVENTS,
            messages: daily(120, 400),
            olderPages: serverPages(40, 10)
          })
          const asked = jest
            .spyOn(pane.repository, 'fetchFirstMessageId')
            .mockRejectedValue(new Error('offline'))
          const older = jest.spyOn(pane.repository, 'saveOlderMessages')

          expect(await screen.findByRole('alert')).toBeTruthy()
          await pane.settled()
          await pane.settled()

          // The address no longer holds the date
          expect(
            routerState.addressWrites.some(
              write => !new URLSearchParams(write).has('date')
            )
          ).toBe(true)
          expect(asked).toHaveBeenCalledTimes(1)
          expect(older).not.toHaveBeenCalled()
        },
        SLOWER
      )

      it(
        '« Jump to the beginning » when the server names no message lands on the oldest message held',
        async () => {
          const { eventId } = await goToDate(
            { messages: daily(120, 20), olderPages: serverPages(2, 10) },
            '1970-01-01',
            repository => {
              jest
                .spyOn(repository, 'fetchFirstMessageId')
                .mockResolvedValue(null)
            }
          )

          expect(eventId).toBe('$m20')
          expect(await screen.findByText('m20')).toBeTruthy()
        },
        SLOWER
      )

      it(
        'a date far back lands on its message, held in memory, without the server',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
          const { pane, older, eventId } = await goToDate(
            { messages: daily(200) },
            dayOf(10)
          )

          expect(eventId).toBe('$m10')
          expect(await screen.findByText('m10')).toBeTruthy()
          await pane.settled()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m10')).toBe(true)
          })
          expect(older).not.toHaveBeenCalled()
        },
        SLOWER
      )

      it(
        'a date far back still gets its 20 pages of the server, whatever memory holds',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
          // 21 pages of 2 on the server, 120 held: the day of m2 is 20
          // pages back, past what memory holds
          const { older, eventId } = await goToDate(
            { messages: daily(120, 42), olderPages: serverPages(21, 2) },
            dayOf(2)
          )

          // The first message of that day, not one of a later day
          expect(eventId).toBe('$m2')
          expect(older).toHaveBeenCalledTimes(20)
          expect(await screen.findByText('m2')).toBeTruthy()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m2')).toBe(true)
          })
        },
        SLOWER
      )

      it(
        'a link to a message held in memory shows it at once, without a view far back',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
          const pane = await openHolding({ messages: held(200) })
          const read = jest.spyOn(pane.repository, 'fetchRoomMessages')
          const older = jest.spyOn(pane.repository, 'saveOlderMessages')

          // A search result, a pin, a link of `?event=`
          pane.follow('$m10')

          expect(await screen.findByText('m10')).toBeTruthy()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m10')).toBe(true)
          })
          await pane.settled()
          expect(anchoredReads(read)).toEqual([])
          expect(older).not.toHaveBeenCalled()
          // The latest messages stay under it
          expect(shows('m199')).toBe(true)
        },
        SLOWER
      )

      it(
        'a link to a message not held reads the view around it, then « Jump to latest » shows the latest page only',
        async () => {
          const pane = await openHolding({
            messages: held(200, 100),
            olderPages: [held(30), held(30, 30), held(40, 60)]
          })
          const read = jest.spyOn(pane.repository, 'fetchRoomMessages')

          pane.follow('$m5')

          // The view far back of D605, as today
          expect(await screen.findByText('m5')).toBeTruthy()
          expect(anchoredReads(read)).toContain('$m5')
          fireEvent.click(await screen.findByTestId('jump-to-latest'))

          expect(await screen.findByText('m299')).toBeTruthy()
          await pane.settled()
          expect(shows('m5')).toBe(false)
          expect(shows('m250')).toBe(true)
          expect(shows('m249')).toBe(false)
          expect(bubbles()).toBe(PAGE)
        },
        SLOWER
      )

      it(
        'a message the view far back brings late is still highlighted two seconds after it shows (#1203)',
        async () => {
          jest.useFakeTimers({ advanceTimers: true })
          try {
            const pane = await openHolding({
              messages: held(200, 100),
              olderPages: [held(30), held(30, 30), held(40, 60)]
            })
            const repository = pane.repository
            const real = repository.fetchRoomMessages.bind(repository)
            // The view around the message takes 3 s to come
            jest
              .spyOn(repository, 'fetchRoomMessages')
              .mockImplementation(async (...args) => {
                if (args[1] !== undefined) {
                  await new Promise(resolve => setTimeout(resolve, 3000))
                }
                return real(...args)
              })
            const marked = (): boolean =>
              screen
                .queryByText('m5')
                ?.closest('[data-message]')
                ?.hasAttribute('data-highlighted') === true
            const after = async (ms: number): Promise<void> => {
              await act(async () => {
                await jest.advanceTimersByTimeAsync(ms)
              })
            }

            pane.follow('$m5')
            await after(3100)
            expect(await screen.findByText('m5')).toBeTruthy()
            await after(1000)

            // 1 s after it shows: the 2 s are not over
            expect(marked()).toBe(true)
            await after(2000)
            expect(marked()).toBe(false)
          } finally {
            jest.useRealTimers()
          }
        },
        SLOWER
      )

      it(
        '« Load earlier » goes on with the server once memory is shown, until the room has no older history',
        async () => {
          const pane = await openHolding({
            messages: held(100, 20),
            olderPages: [held(10), held(10, 10)],
            events: ROOM_EVENTS
          })
          const older = jest.spyOn(pane.repository, 'saveOlderMessages')

          for (let click = 0; click < 6 && earlierButton(); click += 1) {
            fireEvent.click(screen.getByText('chat.older'))
            await pane.settled()
          }

          // Every page of the server read, the oldest message shown
          expect(older).toHaveBeenCalledTimes(2)
          expect(shows('m0')).toBe(true)
          expect(shows('m10')).toBe(true)
          expect(screen.getByText(/^roomLine\.created/)).toBeTruthy()
          expect(earlierButton()).toBeNull()
        },
        SLOWER
      )
    })
  })
})
