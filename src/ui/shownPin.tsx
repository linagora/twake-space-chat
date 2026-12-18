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

export function preview(message: PinnedMessage): ReactNode {
  return (
    message.attachment?.name ?? (
      <InlineMarkdown text={firstPreviewLine(message.text)} />
    )
  )
}

export function spokenPreview(message: PinnedMessage): string {
  return message.attachment?.name ?? toPlainText(firstPreviewLine(message.text))
}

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

export function pinsIn(
  all: readonly PinnedMessage[],
  threadId?: string
): readonly PinnedMessage[] {
  return threadId ? pinsOfThread(all, threadId) : all
}

interface Shown {
  id: string
  way?: 1 | -1
  slideTo?: number
}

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

function slideOf(shown: Shown | undefined, index: number): 1 | -1 | undefined {
  return shown?.slideTo === windowStart(index) ? shown.way : undefined
}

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
