import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'

import { type PinnedMessage } from '@/domain/message'
import { InlineMarkdown } from '@/ds/InlineMarkdown/InlineMarkdown'
import {
  firstPreviewLine,
  toPlainText
} from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { windowStart } from '@/ds/PinnedBanner/PinnedBanner'

import { pinsOfThread } from './pinnedLink'
import { type Translate } from './useI18n'

// What the pinned banner of a thread and the pinned pill of a room's header
// share: how a pin reads on one line, its counter, and which one is shown.

/** What a pin shows on one line: its file name, or its first line. */
export function preview(message: PinnedMessage): ReactNode {
  return (
    message.attachment?.name ?? (
      <InlineMarkdown text={firstPreviewLine(message.text)} />
    )
  )
}

/** `preview` in plain words, for the name of the banner. */
export function spokenPreview(message: PinnedMessage): string {
  return message.attachment?.name ?? toPlainText(firstPreviewLine(message.text))
}

/** « 1/5 » and its words, « 1 of 5 », when several are pinned. */
export function pinCounter(
  t: Translate,
  index: number,
  count: number
): { text: string; spoken: string } | undefined {
  if (count < 2) return undefined
  return {
    text: t('chat.pinnedOf', { index: index + 1, count }),
    spoken: t('chat.pinnedOfSpoken', { index: index + 1, count })
  }
}

/** The pins of a thread, or all of a room's when there is no thread. */
export function pinsIn(
  all: readonly PinnedMessage[],
  threadId?: string
): readonly PinnedMessage[] {
  return threadId ? pinsOfThread(all, threadId) : all
}

/**
 * The shown pin and what its last wheel step animates: `slideTo` is the
 * window start the stepper slid to.
 */
interface Shown {
  id: string
  way?: 1 | -1
  slideTo?: number
}

/**
 * The state after a wheel step from `index`, or nothing at the ends. The
 * strip of the stepper slides only when the step moves its window.
 */
function stepFrom(
  pinned: readonly PinnedMessage[],
  index: number,
  delta: 1 | -1
): Shown | undefined {
  const next = pinned[index + delta]
  if (!next) return undefined
  const start = windowStart(index + delta)
  return {
    id: next.id,
    way: delta,
    slideTo: start === windowStart(index) ? undefined : start
  }
}

/** The way the stepper slides: only while its window is where the step put it. */
function slideOf(shown: Shown | undefined, index: number): 1 | -1 | undefined {
  return shown?.slideTo === windowStart(index) ? shown.way : undefined
}

/**
 * The pin the banner shows, by id, and how to change it: `select` (a row of
 * the menu, a click) and `step` (the wheel, which also gives the `way` the
 * text arrives from, so that only a step animates).
 *
 * How it works: one local state `{ id, way?, slideTo? }`, by id, so that a
 * new pin does not move it and the way counts only while the pin it belongs
 * to is the one shown. `slideTo` is the window start of the stepper the step
 * slid to: the strip slides only while the window is still there, so a pin
 * added later that moves it does not slide it again. When the
 * message of the address (`?event=`) becomes a pin, opened from a card of the
 * pane or a link, the state follows it, without a way, adjusted during render
 * as React advises for state that follows a changing input. Kept after the
 * address forgets the message. The last pinned is shown until the user picks
 * another. Used by: PinnedBar.
 */
export function useShownPin(pinned: readonly PinnedMessage[]): {
  index: number
  way?: 1 | -1
  slide?: 1 | -1
  select: (id: string) => void
  step: (delta: 1 | -1) => void
} {
  const [searchParams] = useSearchParams()
  const linked = searchParams.get('event')
  const linkedPin = pinned.find(message => message.id === linked)?.id
  const [shown, setShown] = useState<Shown>()
  const [seenPin, setSeenPin] = useState<string>()
  if (linkedPin !== seenPin) {
    setSeenPin(linkedPin)
    if (linkedPin) setShown({ id: linkedPin })
  }
  const found = pinned.findIndex(message => message.id === shown?.id)
  const index = Math.max(0, found)
  // A pin that went away leaves no way behind: the fallback just shows
  const current = found < 0 ? undefined : shown
  return {
    index,
    way: current?.way,
    slide: slideOf(current, index),
    select: id => {
      setShown({ id })
    },
    step: delta => {
      const next = stepFrom(pinned, index, delta)
      if (next) setShown(next)
    }
  }
}
