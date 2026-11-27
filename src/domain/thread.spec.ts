import { aThread } from '@/test/builders'

import {
  computeThreadTitle,
  sortThreadsByActivity,
  type ThreadSummary
} from './thread'

const makeThread = (threadId: string, sentAt?: number): ThreadSummary =>
  aThread({
    threadId,
    title: threadId,
    lastReply: sentAt
      ? { senderId: '@a:t', senderName: 'A', text: 'hi', sentAt }
      : null,
    isParticipating: false
  })

describe('computeThreadTitle', () => {
  it('is the root message', () => {
    expect(computeThreadTitle('how about we organize a meeting')).toBe(
      'how about we organize a meeting'
    )
  })

  it('keeps the first line only', () => {
    expect(computeThreadTitle('Release plan\nstep 1\nstep 2')).toBe(
      'Release plan'
    )
  })

  it('cuts a long message with an ellipsis', () => {
    const title = computeThreadTitle('word '.repeat(60))

    expect(title).toHaveLength(100)
    expect(title.endsWith('…')).toBe(true)
  })

  it.each([
    ['a Windows line end', 'Release plan  \r\nstep 1'],
    ['a lone carriage return', 'Release plan\rstep 1'],
    ['spaces ending the first line', 'Release plan \t \nstep 1']
  ])('ends with its first line, with %s', (_case, text) => {
    expect(computeThreadTitle(text)).toBe('Release plan')
  })

  it('keeps 100 characters whole, spaces after them not counted', () => {
    const line = 'a'.repeat(100)

    expect(computeThreadTitle(`${line}   \nmore`)).toBe(line)
  })

  it('cuts 101 characters to 99 and an ellipsis', () => {
    expect(computeThreadTitle('a'.repeat(101))).toBe(`${'a'.repeat(99)}…`)
  })

  it('leaves no space before the ellipsis', () => {
    expect(computeThreadTitle(`${'a'.repeat(98)} bbb`)).toBe(
      `${'a'.repeat(98)}…`
    )
  })

  it('drops an emoji the cut falls inside', () => {
    expect(computeThreadTitle(`${'a'.repeat(98)}😀bbb`)).toBe(
      `${'a'.repeat(98)}…`
    )
  })

  it('keeps an emoji that ends where the cut falls', () => {
    expect(computeThreadTitle(`${'a'.repeat(97)}😀bbb`)).toBe(
      `${'a'.repeat(97)}😀…`
    )
  })

  it('is empty for an empty root', () => {
    expect(computeThreadTitle('  \n ')).toBe('')
  })
})

describe('sortThreadsByActivity', () => {
  it('puts the most recent reply first, and silent threads last', () => {
    const sorted = sortThreadsByActivity([
      makeThread('$old', 100),
      makeThread('$silent'),
      makeThread('$new', 300)
    ])

    expect(sorted.map(thread => thread.threadId)).toEqual([
      '$new',
      '$old',
      '$silent'
    ])
  })
})
