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
import type * as Held from '@/test/heldMessages'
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

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock('./MessageItem', () => ({
  ...jest.requireActual<object>('./MessageItem'),
  MessageItem: jest.requireActual<typeof Held>('@/test/heldMessages')
    .lightMessageItem
}))
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

describe('ChatPane', () => {
  setUpChatPaneSpec()

  describe('a room with many messages held in memory', () => {
    setUpHeldMessages()

    describe('every way to a message', () => {
      const DAY = 24 * 60 * 60 * 1000
      const FIRST_DAY = Date.UTC(2026, 0, 1, 12)
      const SLOWER = 120_000
      const daily = (count: number, from = 0): Message[] =>
        held(count, from).map((message, offset) => ({
          ...message,
          sentAt: FIRST_DAY + (from + offset) * DAY
        }))
      const serverPages = (
        pages: number,
        size: number,
        from = 0
      ): Message[][] =>
        Array.from({ length: pages }, (_, page) =>
          daily(size, from + page * size)
        )
      const dayOf = (index: number): string =>
        new Date(FIRST_DAY + index * DAY).toISOString().slice(0, 10)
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
      const scrolledTo = (shown: jest.SpyInstance, id: string): boolean =>
        shown.mock.contexts.some(
          element => (element as Element).id === `message-${id}`
        )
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
          expect(screen.getByText(/^roomLine\.created/)).toBeTruthy()
          expect(older).not.toHaveBeenCalled()
        },
        SLOWER
      )

      it(
        '« Jump to the beginning » of a long room asks the server once for the first message, not once a page, and ends on it',
        async () => {
          const shown = jest.spyOn(Element.prototype, 'scrollIntoView')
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
          const { older, eventId } = await goToDate(
            { messages: daily(120, 42), olderPages: serverPages(21, 2) },
            dayOf(2)
          )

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

          pane.follow('$m10')

          expect(await screen.findByText('m10')).toBeTruthy()
          await waitFor(() => {
            expect(scrolledTo(shown, '$m10')).toBe(true)
          })
          await pane.settled()
          expect(anchoredReads(read)).toEqual([])
          expect(older).not.toHaveBeenCalled()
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
