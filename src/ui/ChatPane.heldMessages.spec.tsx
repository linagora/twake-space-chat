/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { type RoomEvent } from '@/domain/roomLine'
import { aMessage } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  PEER,
  ROOM,
  anInfo,
  ROOM_EVENTS,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'
import {
  PAGE,
  SLOW,
  held,
  bubbles,
  shows,
  earlierButton,
  loadEarlier,
  openHolding,
  setUpHeldMessages
} from '@/test/heldMessages'
import { savePosition } from '@/ui/scrollMemory'

/*
 * The conversation pane with many messages held in memory: split out of
 * ChatPane.spec.tsx, which ran too long for one worker of the CI.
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

    it(
      'opens on its latest page only, as after a reload',
      async () => {
        await openHolding({ messages: held(200) })

        expect(shows('m199')).toBe(true)
        expect(shows('m150')).toBe(true)
        expect(shows('m149')).toBe(false)
        expect(bubbles()).toBe(PAGE)
      },
      SLOW
    )

    it(
      'shows no room line older than the first message shown',
      async () => {
        const lateJoin: RoomEvent = {
          id: '$late-join',
          at: 10_000_000 + 180 * 60_000 + 30_000,
          kind: 'joined',
          actorId: PEER,
          actorName: 'Peer',
          targetId: PEER,
          targetName: 'Peer'
        }
        await openHolding({
          messages: held(200),
          events: [...ROOM_EVENTS, lateJoin]
        })

        // « Peer created », « Me joined » lie above the page: only the join
        // among the messages shown is there
        expect(screen.getAllByTestId('room-line')).toHaveLength(1)
        expect(screen.queryByText(/^roomLine\.created/)).toBeNull()
      },
      SLOW
    )

    it(
      'offers « Load earlier » while messages are held above, though the server has no more',
      async () => {
        await openHolding({
          messages: held(200),
          info: anInfo({ predecessor: '!old:test' })
        })

        expect(
          (await screen.findByText('chat.older')).closest('button')
        ).not.toBeNull()
        // Not the start of the history yet: no link to the older room
        expect(screen.queryByTestId('room-predecessor')).toBeNull()
      },
      SLOW
    )

    it(
      'shows the next page held in memory on « Load earlier », without asking the server',
      async () => {
        const pane = await openHolding({
          messages: held(200),
          olderPages: [[aMessage({ id: '$server', text: 'from the server' })]]
        })
        const older = jest.spyOn(pane.repository, 'saveOlderMessages')

        await loadEarlier()

        expect(await screen.findByText('m100')).toBeTruthy()
        expect(shows('m99')).toBe(false)
        expect(bubbles()).toBe(2 * PAGE)
        expect(older).not.toHaveBeenCalled()
      },
      SLOW
    )

    it(
      'asks the server for older messages only once every message held is shown',
      async () => {
        const pane = await openHolding({
          messages: held(100),
          olderPages: [[aMessage({ id: '$server', text: 'from the server' })]]
        })
        const older = jest.spyOn(pane.repository, 'saveOlderMessages')

        await loadEarlier()
        expect(await screen.findByText('m0')).toBeTruthy()
        await pane.settled()
        expect(older).not.toHaveBeenCalled()

        await loadEarlier()
        expect(await screen.findByText('from the server')).toBeTruthy()
        expect(older).toHaveBeenCalledTimes(1)
      },
      SLOW
    )

    it(
      'offers no « Load earlier » once every message held is shown and the server has no more',
      async () => {
        const pane = await openHolding({ messages: held(80) })

        await loadEarlier()
        expect(await screen.findByText('m0')).toBeTruthy()
        await pane.settled()

        expect(earlierButton()).toBeNull()
      },
      SLOW
    )

    it(
      'keeps the earlier messages shown as new ones arrive',
      async () => {
        const pane = await openHolding({ messages: held(200) })

        await pane.receive(held(210))

        expect(await screen.findByText('m209')).toBeTruthy()
        // Appended under what was shown: nothing goes at the top
        expect(shows('m150')).toBe(true)
        expect(shows('m149')).toBe(false)
        expect(bubbles()).toBe(PAGE + 10)
      },
      SLOW
    )

    it(
      'keeps what « Load earlier » showed as new ones arrive',
      async () => {
        const pane = await openHolding({ messages: held(200) })
        await loadEarlier()
        await screen.findByText('m100')

        await pane.receive(held(205))

        expect(await screen.findByText('m204')).toBeTruthy()
        expect(shows('m100')).toBe(true)
        expect(bubbles()).toBe(2 * PAGE + 5)
      },
      SLOW
    )

    it(
      'opens again on the latest page when the user comes back to the room',
      async () => {
        const pane = await openHolding({ messages: held(200) })
        await loadEarlier()
        await screen.findByText('m100')

        pane.reopen()

        expect(await screen.findByText('m199')).toBeTruthy()
        await pane.settled()
        expect(shows('m100')).toBe(false)
        expect(bubbles()).toBe(PAGE)
      },
      SLOW
    )

    it(
      'reaches back to the first unread message, under its « New messages » separator',
      async () => {
        await openHolding({
          messages: held(200),
          readStates: [
            {
              roomId: ROOM,
              main: {
                unreadCount: 80,
                mentionCount: 0,
                latestEventId: '$m199'
              },
              threads: []
            }
          ]
        })

        // The 80 latest are unread: the first of them is m120
        expect(await screen.findByText('chat.newMessages')).toBeTruthy()
        expect(shows('m120')).toBe(true)
        expect(shows('m0')).toBe(false)
        expect(bubbles()).toBeLessThan(200)
      },
      SLOW
    )

    it(
      'reaches back to the message where the reader left the room',
      async () => {
        savePosition(ROOM, { messageId: '$m60', offset: 0 })

        await openHolding({ messages: held(200) })

        expect(shows('m60')).toBe(true)
        expect(shows('m0')).toBe(false)
        expect(bubbles()).toBeLessThan(200)
      },
      SLOW
    )

    it(
      'reaches back to a linked message held in memory, without a jump',
      async () => {
        const shown = jest.spyOn(Element.prototype, 'scrollIntoView')

        await openHolding({ messages: held(200) }, { focusEventId: '$m60' })

        expect(shows('m60')).toBe(true)
        expect(shows('m0')).toBe(false)
        expect(bubbles()).toBeLessThan(200)
        // Scrolled to where it is
        await waitFor(() => {
          expect(
            shown.mock.contexts.some(
              element => (element as Element).id === 'message-$m60'
            )
          ).toBe(true)
        })
        // No view far back read around it: the latest messages stay
        expect(shows('m199')).toBe(true)
      },
      SLOW
    )

    it(
      'counts the new messages below over the whole room',
      async () => {
        const pane = await openHolding({ messages: held(200) })
        const timeline = screen.getByRole('log', { name: 'chat.timeline' })
        timeline.scrollTop = 0
        fireEvent.scroll(timeline)

        await pane.receive(held(203))

        expect(
          await screen.findByLabelText(
            'chat.jumpToLatest, chat.newBelow {"smart_count":3}'
          )
        ).toBeTruthy()
      },
      SLOW
    )

    // Images and videos above the message a room opened on take their
    // height as they load (the Timeline sees a resize): the message stays
    // where it was on screen, until the reader moves or is at the bottom
    describe('content above the message it opened on growing', () => {
      /** Where the message sits in the list, before anything grows. */
      const TOP_IN_LIST = 300
      /** The « New messages » separator just above a message, px. */
      const SEPARATOR = 30
      const GROWTH = 120
      const resizes: ResizeObserverCallback[] = []
      let grown = 0
      let watched = ''
      const timeline = (): HTMLElement =>
        screen.getByRole('log', { name: 'chat.timeline' })
      /** The distance of the message from the top of the timeline on screen. */
      const topOnScreen = (id: string): number =>
        (document.getElementById(`message-${id}`)?.getBoundingClientRect()
          .top ?? Number.NaN) - timeline().getBoundingClientRect().top
      /** Images above the message loaded: it is lower in the list. */
      const growAbove = (): void => {
        grown += GROWTH
        act(() => {
          for (const resized of resizes) {
            resized([], {} as ResizeObserver)
          }
        })
      }
      const rect = (top: number): DOMRect => ({
        top,
        bottom: top + 40,
        y: top,
        left: 0,
        right: 0,
        x: 0,
        width: 0,
        height: 40,
        toJSON: () => ({})
      })
      /** A layout of the watched message only; the list scrolls over it. */
      function layOut(id: string): void {
        watched = `message-${id}`
        jest
          .spyOn(Element.prototype, 'getBoundingClientRect')
          .mockImplementation(function (this: Element): DOMRect {
            const scrolled = this.closest('[role="log"]')?.scrollTop ?? 0
            const top = TOP_IN_LIST + grown - scrolled
            if (this.id === watched) return rect(top)
            if (
              this.getAttribute('role') === 'separator' &&
              this.nextElementSibling?.id === watched
            ) {
              return rect(top - SEPARATOR)
            }
            return rect(0)
          })
      }

      // The wheel of the reader is told apart from a pointer: jsdom has none
      const hadPointerEvent = 'PointerEvent' in globalThis
      beforeAll(() => {
        if (!hadPointerEvent) {
          Object.assign(globalThis, {
            PointerEvent: class extends MouseEvent {}
          })
        }
      })
      afterAll(() => {
        if (!hadPointerEvent) Reflect.deleteProperty(globalThis, 'PointerEvent')
      })

      let noLayout: typeof ResizeObserver
      beforeEach(() => {
        grown = 0
        resizes.length = 0
        noLayout = globalThis.ResizeObserver
        globalThis.ResizeObserver = class {
          constructor(callback: ResizeObserverCallback) {
            resizes.push(callback)
          }
          observe = (): void => undefined
          unobserve = (): void => undefined
          disconnect = (): void => undefined
        }
      })
      afterEach(() => {
        globalThis.ResizeObserver = noLayout
      })

      it(
        'keeps the message where the reader left the room in place',
        async () => {
          savePosition(ROOM, { messageId: '$m60', offset: 40 })
          layOut('$m60')

          await openHolding({ messages: held(200) })
          await waitFor(() => {
            expect(topOnScreen('$m60')).toBe(40)
          })
          growAbove()
          growAbove()

          expect(topOnScreen('$m60')).toBe(40)
        },
        SLOW
      )

      it(
        'keeps the first unread message in place, under its separator',
        async () => {
          layOut('$m120')

          await openHolding({
            messages: held(200),
            readStates: [
              {
                roomId: ROOM,
                main: {
                  unreadCount: 80,
                  mentionCount: 0,
                  latestEventId: '$m199'
                },
                threads: []
              }
            ]
          })
          await waitFor(() => {
            expect(topOnScreen('$m120')).toBe(SEPARATOR)
          })
          growAbove()

          expect(topOnScreen('$m120')).toBe(SEPARATOR)
        },
        SLOW
      )

      it(
        'no longer moves the timeline once the reader scrolled by themselves',
        async () => {
          savePosition(ROOM, { messageId: '$m60', offset: 40 })
          layOut('$m60')
          await openHolding({ messages: held(200) })
          await waitFor(() => {
            expect(topOnScreen('$m60')).toBe(40)
          })

          // The wheel, then the scroll it makes
          fireEvent.wheel(timeline())
          timeline().scrollTop += 50
          fireEvent.scroll(timeline())
          const scrolled = timeline().scrollTop
          growAbove()

          expect(timeline().scrollTop).toBe(scrolled)
          expect(topOnScreen('$m60')).toBe(40 - 50 + GROWTH)
        },
        SLOW
      )

      it(
        'stays at the latest messages once the reader went down to them',
        async () => {
          savePosition(ROOM, { messageId: '$m60', offset: 40 })
          layOut('$m60')
          await openHolding({ messages: held(200) })
          await waitFor(() => {
            expect(topOnScreen('$m60')).toBe(40)
          })

          // Down to the end of the list (1000 high, 400 shown)
          timeline().scrollTop = 600
          fireEvent.scroll(timeline())
          growAbove()

          expect(timeline().scrollTop).toBeGreaterThanOrEqual(600)
        },
        SLOW
      )
    })
  })
})
