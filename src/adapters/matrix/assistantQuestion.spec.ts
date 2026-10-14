import { MatrixEvent } from 'matrix-js-sdk'

import { type AssistantQuestion } from '@/domain/assistantQuestion'

import { readAssistantQuestion } from './assistantQuestion'

const read = (mark: unknown): AssistantQuestion | 'malformed' | null =>
  readAssistantQuestion(
    new MatrixEvent({
      type: 'm.room.message',
      content: { 'app.twake.assistant.question': mark }
    })
  )

describe('readAssistantQuestion', () => {
  it('keeps the old mark valid', () => {
    expect(read({ id: 'q', expires_ts: 5 })).toEqual({ id: 'q', expiresAt: 5 })
  })

  it('reads the title and the meeting of the harness', () => {
    expect(
      read({
        id: 'q',
        expires_ts: 5,
        kind: 'meeting',
        room_id: '!r:t',
        with: ['@michel:t', 3],
        start_ts: 10,
        end_ts: 20,
        title: 'Call with Michel'
      })
    ).toEqual({
      id: 'q',
      expiresAt: 5,
      title: 'Call with Michel',
      meeting: {
        roomId: '!r:t',
        withIds: ['@michel:t'],
        startTs: 10,
        endTs: 20
      }
    })
  })

  it('leaves a meeting without times out, the question stays valid', () => {
    expect(
      read({ id: 'q', expires_ts: 5, kind: 'meeting', start_ts: 'soon' })
    ).toEqual({ id: 'q', expiresAt: 5 })
  })

  it('refuses a mark without id', () => {
    expect(read({ expires_ts: 5 })).toBe('malformed')
  })
})
