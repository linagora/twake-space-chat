/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Message } from '@/domain/message'
import { aMessage, aThread } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  DIRECT,
  type Pane,
  type PaneProps,
  ROOM,
  type Seed,
  anInfo,
  channel,
  composerField,
  opened,
  pressEscape,
  renderPane,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'
import { expandCall } from '@/ui/calls/callPlacement'
import { savePosition, savedPosition } from '@/ui/scrollMemory'

/*
 * The conversation pane and the call of its room: split out of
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

  describe('a call of the room', () => {
    afterEach(() => {
      // Where the call shows outlives a test
      act(() => {
        expandCall()
      })
    })

    /** The message that opens the thread of a call started now (D105). */
    const callRoot = (overrides: Partial<Message> = {}): Message =>
      aMessage({
        id: '$call',
        text: 'Meeting started',
        isCallThreadRoot: true,
        sentAt: Date.now(),
        ...overrides
      })
    const said = aMessage({ id: '$said', text: 'Standup at ten', sentAt: 1 })

    /** A channel in a call, the user in it; its thread holds `reply`. */
    async function inCall(
      seed: Seed = {},
      props: PaneProps = {}
    ): Promise<Pane> {
      const pane = renderPane(
        {
          room: channel(),
          info: anInfo(),
          messages: [said, callRoot()],
          hasCalls: true,
          ...seed
        },
        props
      )
      pane.repository.seedThread('$call', [
        callRoot(),
        aMessage({ id: '$reply', text: 'Can you hear me', sentAt: Date.now() })
      ])
      await opened(seed.info?.name ?? 'General')
      await pane.joinCall()
      await screen.findByTestId('leave-call')
      return pane
    }

    const channelTimeline = (): HTMLElement | null =>
      screen.queryByRole('log', { name: 'chat.timeline' })

    describe('in a channel', () => {
      it('puts its chat in a thread of its own, the channel put away', async () => {
        await inCall()

        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
        expect(await screen.findByText('Can you hear me')).toBeTruthy()
        expect(
          screen.getByRole('button', { name: 'call.showChannel' })
        ).toBeTruthy()
        expect(channelTimeline()).toBeNull()
      })

      it('shows the channel a press away, and the thread again', async () => {
        const { analytics } = await inCall()

        fireEvent.click(
          await screen.findByRole('button', { name: 'call.showChannel' })
        )

        expect(
          await screen.findByRole('log', { name: 'chat.timeline' })
        ).toBeTruthy()
        expect(screen.getByText('Standup at ten')).toBeTruthy()
        expect(
          screen.queryByRole('heading', { name: 'call.thread' })
        ).toBeNull()
        expect(screen.queryByText('Can you hear me')).toBeNull()
        expect(analytics.events).toContainEqual({
          name: 'call_channel_shown',
          roomId: ROOM,
          isShown: true,
          input: 'pointer'
        })

        fireEvent.click(screen.getByRole('button', { name: 'call.showThread' }))

        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
        expect(channelTimeline()).toBeNull()
        expect(analytics.events).toContainEqual({
          name: 'call_channel_shown',
          roomId: ROOM,
          isShown: false,
          input: 'pointer'
        })
      })

      it('shows the thread of a new call, even after the user chose the channel', async () => {
        const pane = await inCall()
        fireEvent.click(
          await screen.findByRole('button', { name: 'call.showChannel' })
        )
        await screen.findByRole('button', { name: 'call.showThread' })

        // A minute later, another call thread opens (outside the race)
        const next = callRoot({ id: '$next', sentAt: Date.now() + 60_000 })
        pane.repository.seedThread('$next', [next])
        await pane.receive([
          said,
          callRoot({ sentAt: Date.now() - 60_000 }),
          next
        ])

        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
        expect(
          screen.getByRole('button', { name: 'call.showChannel' })
        ).toBeTruthy()
      })

      it('keeps the channel when the call has no thread yet', async () => {
        await inCall({ messages: [said] })

        expect(await screen.findByText('Standup at ten')).toBeTruthy()
        expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
      })

      it('keeps the channel when its call thread is of an old call', async () => {
        await inCall({
          messages: [said, callRoot({ sentAt: Date.now() - 13 * 3_600_000 })]
        })

        expect(await screen.findByText('Standup at ten')).toBeTruthy()
        expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
      })

      it('inside Twake Space, has its thread too', async () => {
        const pane = renderPane(
          {
            room: channel(),
            info: anInfo(),
            messages: [said, callRoot()],
            hasCalls: true
          },
          { isEmbedded: true }
        )
        await opened()
        await pane.joinCall()

        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
      })
    })

    describe('a thread opened from the channel shown beside the call (#962)', () => {
      const lunch = aMessage({
        id: '$lunch',
        text: 'Lunch plans',
        sentAt: 2,
        thread: aThread({
          threadId: '$lunch',
          replyCount: 1,
          lastReply: {
            senderId: '@a:t',
            senderName: 'A',
            text: 'Pizza at noon',
            sentAt: 3
          }
        })
      })
      // The card under the root « Lunch plans » (D800: it no longer shows the last reply)
      const lunchCard = (): HTMLElement => {
        const root = screen
          .getAllByTestId('message')
          .find(each => each.textContent.includes('Lunch plans'))
        if (!root) throw new Error('no message « Lunch plans »')
        return within(root).getByTestId('thread-card')
      }
      const inChannelView = async (
        onOpenThread = jest.fn()
      ): Promise<{ pane: Pane; onOpenThread: jest.Mock }> => {
        const pane = await inCall(
          { messages: [said, lunch, callRoot()] },
          { onOpenThread }
        )
        pane.repository.seedThread('$lunch', [
          lunch,
          aMessage({ id: '$pizza', text: 'Pizza at noon', sentAt: 3 })
        ])
        fireEvent.click(
          await screen.findByRole('button', { name: 'call.showChannel' })
        )
        await screen.findByRole('log', { name: 'chat.timeline' })
        return { pane, onOpenThread }
      }

      it('shows the thread in the column of the call, not in a floating window', async () => {
        const { onOpenThread } = await inChannelView()

        fireEvent.click(lunchCard())

        const replies = await screen.findByRole('log', {
          name: 'chat.threadTimeline'
        })
        expect(await within(replies).findByText('Pizza at noon')).toBeTruthy()
        expect(onOpenThread).not.toHaveBeenCalled()
      })

      it('offers a Back button in place of the channel', async () => {
        await inChannelView()

        fireEvent.click(lunchCard())

        expect(
          await screen.findByRole('button', { name: 'common.back' })
        ).toBeTruthy()
        expect(channelTimeline()).toBeNull()
      })

      it('goes back to the channel with Back', async () => {
        await inChannelView()
        fireEvent.click(lunchCard())
        fireEvent.click(
          await screen.findByRole('button', { name: 'common.back' })
        )

        expect(
          await screen.findByRole('log', { name: 'chat.timeline' })
        ).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'common.back' })).toBeNull()
        // The card of the thread is under its root again
        expect(lunchCard()).toBeTruthy()
      })

      it('goes back to the thread of the call from the toggle', async () => {
        await inChannelView()
        fireEvent.click(lunchCard())
        await screen.findByRole('button', { name: 'common.back' })

        fireEvent.click(screen.getByRole('button', { name: 'call.showThread' }))

        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'common.back' })).toBeNull()
      })

      // Review of #962: a call joined again starts as any join does, with its
      // thread (D105), not on the thread opened during the previous one
      it('joined again after the call ended, shows the call thread, not the thread opened before', async () => {
        const { pane } = await inChannelView()
        fireEvent.click(lunchCard())
        await screen.findByRole('button', { name: 'common.back' })

        fireEvent.click(screen.getByTestId('leave-call'))
        await waitFor(() => {
          expect(screen.queryByTestId('leave-call')).toBeNull()
        })
        await pane.joinCall()
        await screen.findByTestId('leave-call')

        expect(screen.queryByRole('button', { name: 'common.back' })).toBeNull()
        expect(
          await screen.findByRole('heading', { name: 'call.thread' })
        ).toBeTruthy()
        expect(await screen.findByText('Can you hear me')).toBeTruthy()
      })

      // D509: a thread opened with a mouse puts the caret in its reply field
      it('puts the caret in the reply field of the thread opened beside the call', async () => {
        await inChannelView()

        fireEvent.click(lunchCard())
        await screen.findByRole('button', { name: 'common.back' })

        await waitFor(() => {
          expect(document.activeElement).toBe(
            screen.getByRole('textbox', { name: 'chat.replyInThread' })
          )
        })
      })

      it('gives the focus back to the channel with Back, never to the page', async () => {
        await inChannelView()
        fireEvent.click(lunchCard())
        // A press focuses the button first, as a browser does
        const back = await screen.findByRole('button', { name: 'common.back' })
        act(() => {
          back.focus()
        })
        fireEvent.click(back)
        const timeline = await screen.findByRole('log', {
          name: 'chat.timeline'
        })

        await waitFor(() => {
          expect(document.activeElement).not.toBe(document.body)
        })
        const focused = document.activeElement
        const inChannel =
          focused === screen.getByRole('button', { name: 'call.showThread' }) ||
          focused === composerField() ||
          timeline.contains(focused)
        expect(inChannel).toBe(true)
      })

      describe('Escape (D762)', () => {
        const backButton = (): HTMLElement | null =>
          screen.queryByRole('button', { name: 'common.back' })
        const inLunchThread = async (): Promise<void> => {
          await inChannelView()
          fireEvent.click(lunchCard())
          await screen.findByRole('button', { name: 'common.back' })
          act(() => {
            screen.getByRole('textbox', { name: 'chat.replyInThread' }).focus()
          })
        }

        it('goes back to the channel from the thread, as Back does', async () => {
          await inLunchThread()

          pressEscape()

          expect(
            await screen.findByRole('log', { name: 'chat.timeline' })
          ).toBeTruthy()
          expect(backButton()).toBeNull()
        })

        it('closes the menu of a reply first, then goes back to the channel', async () => {
          await inLunchThread()
          const replies = screen.getByRole('log', {
            name: 'chat.threadTimeline'
          })
          await within(replies).findByText('Pizza at noon')
          const pizza = within(replies)
            .getAllByTestId('message')
            .find(each => each.textContent.includes('Pizza at noon'))
          if (!pizza) throw new Error('no reply « Pizza at noon »')
          fireEvent.click(
            within(pizza).getByRole('button', { name: 'chat.actions' })
          )
          const menu = await screen.findByRole('menu')
          act(() => {
            within(menu).getAllByRole('menuitem')[0]?.focus()
          })

          pressEscape()

          await waitFor(() => {
            expect(screen.queryByRole('menu')).toBeNull()
          })
          // One press, one thing: the thread is still there
          expect(backButton()).not.toBeNull()
          expect(channelTimeline()).toBeNull()

          act(() => {
            screen.getByRole('textbox', { name: 'chat.replyInThread' }).focus()
          })
          pressEscape()

          expect(
            await screen.findByRole('log', { name: 'chat.timeline' })
          ).toBeTruthy()
          expect(backButton()).toBeNull()
        })

        it('leaves the channel beside the call as it is when no thread is open', async () => {
          await inChannelView()
          act(() => {
            screen.getByRole('log', { name: 'chat.timeline' }).focus()
          })

          pressEscape()

          expect(
            screen.getByRole('log', { name: 'chat.timeline' })
          ).toBeTruthy()
          expect(
            screen.queryByRole('heading', { name: 'call.thread' })
          ).toBeNull()
        })

        it('leaves the thread of the call as it is', async () => {
          await inCall()
          await screen.findByRole('heading', { name: 'call.thread' })
          act(() => {
            screen.getByRole('textbox', { name: 'chat.replyInThread' }).focus()
          })

          pressEscape()

          expect(
            screen.getByRole('heading', { name: 'call.thread' })
          ).toBeTruthy()
          expect(channelTimeline()).toBeNull()
        })
      })

      // « Back returns to the channel where the reader left it » (Dxxx of
      // #962). jsdom lays nothing out, so the scroll cannot be measured (the
      // toggle of the call thread, which keeps the place in a browser, also
      // lands at 0 here): the place kept for the channel is read where the
      // app keeps it. Back, pressed while the channel is put away, must not
      // write over the place noted when the thread opened
      it('keeps the place noted when the thread opened, not one read at Back', async () => {
        await inChannelView()
        fireEvent.click(lunchCard())
        await screen.findByRole('button', { name: 'common.back' })
        // Where the reader was, as the opening of the thread noted it
        const noted = { messageId: '$lunch', offset: 40 }
        savePosition(ROOM, noted)

        fireEvent.click(screen.getByRole('button', { name: 'common.back' }))
        await screen.findByRole('log', { name: 'chat.timeline' })

        expect(savedPosition(ROOM)).toEqual(noted)
      })
    })

    it('opens a thread in its floating window outside a call, as before', async () => {
      const onOpenThread = jest.fn()
      const lunch = aMessage({
        id: '$lunch',
        text: 'Lunch plans',
        sentAt: 2,
        thread: aThread({ threadId: '$lunch' })
      })
      renderPane(
        { room: channel(), info: anInfo(), messages: [said, lunch] },
        { onOpenThread }
      )
      await opened()

      fireEvent.click(await screen.findByTestId('thread-card'))

      expect(onOpenThread).toHaveBeenCalledWith('$lunch')
      expect(screen.queryByRole('button', { name: 'common.back' })).toBeNull()
    })

    it('opens a thread in its floating window in the call of a direct room, as before', async () => {
      const onOpenThread = jest.fn()
      const lunch = aMessage({
        id: '$lunch',
        text: 'Lunch plans',
        sentAt: 2,
        thread: aThread({ threadId: '$lunch' })
      })
      await inCall({ ...DIRECT, messages: [said, lunch] }, { onOpenThread })

      fireEvent.click(await screen.findByTestId('thread-card'))

      expect(onOpenThread).toHaveBeenCalledWith('$lunch')
    })

    it('keeps the conversation of a direct call, never a thread', async () => {
      await inCall({ ...DIRECT, messages: [said, callRoot()] })

      expect(await screen.findByText('Standup at ten')).toBeTruthy()
      expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
    })

    it('keeps the conversation of a voice room, never a thread', async () => {
      await inCall({ room: channel({ isVoice: true }) })

      expect(await screen.findByText('Standup at ten')).toBeTruthy()
      expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
    })

    it('keeps the conversation where the user may not post', async () => {
      await inCall({ room: channel({ postPowerLevel: 50 }) })

      expect(await screen.findByText('Standup at ten')).toBeTruthy()
      expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
    })

    it('shows no call thread to a user who is not in the call', async () => {
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [said, callRoot()],
        hasCalls: true
      })

      expect(await screen.findByText('Standup at ten')).toBeTruthy()
      expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
      expect(screen.queryByTestId('leave-call')).toBeNull()
    })

    it('goes to a window of its own on request, the room as without a call', async () => {
      const { analytics } = await inCall()

      fireEvent.click(screen.getByTestId('call-detach'))

      await waitFor(() => {
        expect(screen.queryByTestId('leave-call')).toBeNull()
      })
      expect(screen.getByText('Standup at ten')).toBeTruthy()
      expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
      expect(analytics.events).toContainEqual({
        name: 'call_window_changed',
        roomId: ROOM,
        change: 'detached',
        input: 'pointer'
      })
    })

    it('stays in its place inside Twake Space, which draws the call (D91)', async () => {
      const pane = renderPane(
        { room: channel(), info: anInfo(), messages: [said], hasCalls: true },
        { isEmbedded: true }
      )
      await opened()
      await pane.joinCall()

      expect(await screen.findByTestId('leave-call')).toBeTruthy()
      expect(screen.queryByTestId('call-detach')).toBeNull()
    })

    // In a meeting the band of the pinned messages is not needed (Clément,
    // 2026-11-25): none while the user is in the call of the room, the band
    // as before outside it.
    describe('the band of its pinned messages', () => {
      /** « Pinned message », then its text (D851: words joined by commas). */
      const PINNED_BAND = /^chat\.pinned, (.+, )?Standup at ten$/
      const pinnedBand = (): HTMLElement | null =>
        screen.queryByRole('button', { name: PINNED_BAND })

      it.each([
        ['a channel', { room: channel(), info: anInfo() }],
        ['a direct message', DIRECT]
      ] as const)(
        'shows above %s while the user is not in its call',
        async (_kind, seed) => {
          renderPane({
            ...seed,
            messages: [said],
            pinnedIds: ['$said'],
            hasCalls: true
          })

          expect(
            await screen.findByRole('button', { name: PINNED_BAND })
          ).toBeTruthy()
        }
      )

      it.each([
        ['a channel', { room: channel(), info: anInfo() }, 'General'],
        ['a direct message', DIRECT, 'Peer']
      ] as const)(
        'goes away above %s once the user is in its call',
        async (_kind, seed, name) => {
          const pane = renderPane({
            ...seed,
            messages: [said],
            pinnedIds: ['$said'],
            hasCalls: true
          })
          await opened(name)
          await screen.findByRole('button', { name: PINNED_BAND })

          await pane.joinCall()
          await screen.findByTestId('leave-call')

          expect(pinnedBand()).toBeNull()
        }
      )

      it('shows again once the user left the call', async () => {
        const pane = renderPane({
          room: channel(),
          info: anInfo(),
          messages: [said],
          pinnedIds: ['$said'],
          hasCalls: true
        })
        await opened()
        await screen.findByRole('button', { name: PINNED_BAND })
        await pane.joinCall()

        fireEvent.click(await screen.findByTestId('leave-call'))

        await waitFor(() => {
          expect(screen.queryByTestId('leave-call')).toBeNull()
        })
        expect(
          await screen.findByRole('button', { name: PINNED_BAND })
        ).toBeTruthy()
      })
    })
  })
})
