/** @jest-environment jsdom */
import { screen, waitFor } from '@testing-library/react'

import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { aMessage } from '@/test/builders'

import type * as Mocks from '@/test/chatPaneMocks'
import {
  DESKTOP,
  PHONE,
  anInfo,
  atWidth,
  channel,
  opened,
  renderPane,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'

/*
 * The composer of a room on a phone (need of Clément, 2026-12-09, Figma
 * « mobile modern composer »): the conversation runs behind it. From 769 px up
 * it sits under the conversation as before.
 */

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

jest.mock('./useGifPicker', () => ({
  useGifPicker: () => ({ tab: undefined, isSending: true, progress: 40 })
}))

describe('ChatPane, the composer over the conversation', () => {
  setUpChatPaneSpec()

  it('floats over the conversation on a phone, with the new composer', async () => {
    atWidth(PHONE)
    renderPane({ room: channel(), info: anInfo() })

    await opened()
    const marked = screen
      .getByTestId('composer')
      .closest('[data-composer-floats]')
    expect(marked).not.toBeNull()
    expect(marked?.contains(screen.getByTestId('timeline'))).toBe(true)
  })

  it('floats over the conversation from 769 px up too, with the new composer (Swann, 2026-12-11)', async () => {
    atWidth(DESKTOP)
    renderPane({ room: channel(), info: anInfo() })

    await opened()
    const marked = screen
      .getByTestId('composer')
      .closest('[data-composer-floats]')
    expect(marked).not.toBeNull()
    expect(marked?.contains(screen.getByTestId('timeline'))).toBe(true)
  })

  describe('the upload progress while the composer floats (Swann, 2026-12-11, D930)', () => {
    afterEach(() => {
      jest.restoreAllMocks()
    })

    /** A GIF goes out and never finishes: its bar stays on screen. */
    async function sendingAGif(style: 'new' | 'classic'): Promise<HTMLElement> {
      jest
        .spyOn(InMemoryChatRepository.prototype, 'fetchComposerStyle')
        .mockResolvedValue(style)
      renderPane({ room: channel(), info: anInfo() })
      await opened()
      return screen.findByTestId('upload-progress')
    }
    /** The bar or one of its ancestors is above the timeline: positioned, z-index 1. */
    const isAboveTimeline = (bar: HTMLElement): boolean => {
      for (
        let node: HTMLElement | null = bar;
        node && !node.hasAttribute('data-composer-floats');
        node = node.parentElement
      ) {
        const style = getComputedStyle(node)
        if (style.position === 'relative' && style.zIndex === '1') return true
      }
      return false
    }

    it.each([
      ['from 769 px up', DESKTOP],
      ['on a phone', PHONE]
    ])(
      'stays above the timeline %s, as the composer does',
      async (_l, width) => {
        atWidth(width)
        const bar = await sendingAGif('new')

        expect(isAboveTimeline(bar)).toBe(true)
      }
    )

    it('stays in the flow, under the timeline, with the classic composer', async () => {
      atWidth(DESKTOP)
      const bar = await sendingAGif('classic')

      await waitFor(() => {
        expect(
          screen.getByTestId('timeline').closest('[data-composer-floats]')
        ).toBeNull()
      })
      expect(isAboveTimeline(bar)).toBe(false)
    })
  })

  describe('as the real browser lays it out (a room with messages, the composer measured)', () => {
    const CARD = 96
    const original = {
      observer: globalThis.ResizeObserver,
      offsetHeight: Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        'offsetHeight'
      )
    }
    beforeEach(() => {
      // A browser tells the height of what is observed at once
      globalThis.ResizeObserver = class implements ResizeObserver {
        constructor(private readonly callback: ResizeObserverCallback) {}
        observe(): void {
          this.callback([], this)
        }
        unobserve(): void {
          /* unused */
        }
        disconnect(): void {
          /* unused */
        }
      }
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
        configurable: true,
        get: () => CARD
      })
    })
    afterEach(() => {
      globalThis.ResizeObserver = original.observer
      if (original.offsetHeight)
        Object.defineProperty(
          HTMLElement.prototype,
          'offsetHeight',
          original.offsetHeight
        )
    })

    it.each([
      ['from 769 px up', DESKTOP],
      ['on a phone', PHONE]
    ])(
      'lets the timeline run under the composer %s: the element that marks the float holds it and says how tall the composer is',
      async (_label, width) => {
        atWidth(width)
        renderPane({
          room: channel(),
          info: anInfo(),
          messages: [aMessage({ id: '$one', text: 'hello there' })]
        })

        await screen.findByText('hello there')
        const marked = screen
          .getByTestId('timeline')
          .closest<HTMLElement>('[data-composer-floats]')
        expect(marked).not.toBeNull()
        expect(marked?.style.getPropertyValue('--composer-height')).toBe(
          `${String(CARD)}px`
        )
      }
    )

    it('gives the floating card a shadow from 769 px up (Swann, 2026-12-11)', async () => {
      atWidth(DESKTOP)
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage({ id: '$one', text: 'hello there' })]
      })

      await screen.findByText('hello there')
      const shadow = getComputedStyle(
        screen.getByTestId('composer-field')
      ).boxShadow
      expect(shadow).not.toBe('')
      expect(shadow).not.toBe('none')
    })

    it('draws a shadow whose colour exists: every custom property it reads is defined by the theme (a browser drops the whole shadow otherwise)', async () => {
      atWidth(DESKTOP)
      renderPane({
        room: channel(),
        info: anInfo(),
        messages: [aMessage({ id: '$one', text: 'hello there' })]
      })

      await screen.findByText('hello there')
      const shadow = getComputedStyle(
        screen.getByTestId('composer-field')
      ).boxShadow
      const defined = [...document.styleSheets]
        .flatMap(sheet => [...sheet.cssRules].map(rule => rule.cssText))
        .join('\n')
      const read = [...shadow.matchAll(/var\((--[\w-]+)/g)].map(m => m[1])
      expect(
        read.filter(name => !defined.includes(`${String(name)}:`))
      ).toEqual([])
    })
  })
})
