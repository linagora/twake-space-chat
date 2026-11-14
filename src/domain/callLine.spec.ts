// A call is one line of the conversation (Clément, 2026-11-13): the caller's
// client writes one event `app.twake.chat.call` when the call ends or the
// ring lapses (custom name under `app.twake.*`, D418; in the clear, D108).
// `toCallLine(content, isOwn)` reads its content for one reader: `isOwn` is
// « the reader sent it » (the caller). Null for anything not a call event.
import { CALL_LINE_TYPE, toCallLine } from './callLine'

const ended = { intent: 'video', started_ts: 1_000, ended_ts: 61_000 }

describe('toCallLine', () => {
  it('names the event type of the line', () => {
    expect(CALL_LINE_TYPE).toBe('app.twake.chat.call')
  })

  it('an answered call of someone else: incoming, with its duration', () => {
    expect(
      toCallLine(
        { ...ended, answered_ts: 2_000, ended_ts: 2_000 + 1_008_000 },
        false
      )
    ).toEqual({
      direction: 'incoming',
      isVideo: true,
      outcome: 'answered',
      durationMs: 1_008_000
    })
  })

  it('an answered call of the reader: outgoing, voice when its intent is audio', () => {
    expect(
      toCallLine(
        { intent: 'audio', started_ts: 1, answered_ts: 5, ended_ts: 65 },
        true
      )
    ).toEqual({
      direction: 'outgoing',
      isVideo: false,
      outcome: 'answered',
      durationMs: 60
    })
  })

  it('a call nobody answered is missed for the one who was rung', () => {
    const line = toCallLine(ended, false)
    expect(line).toMatchObject({
      direction: 'incoming',
      isVideo: true,
      outcome: 'missed'
    })
    expect(line).not.toHaveProperty('durationMs')
  })

  it('a call nobody answered is canceled for the one who rang', () => {
    const line = toCallLine({ ...ended, intent: 'audio' }, true)
    expect(line).toMatchObject({
      direction: 'outgoing',
      isVideo: false,
      outcome: 'canceled'
    })
    expect(line).not.toHaveProperty('durationMs')
  })

  it.each([
    ['not an object', 'call'],
    ['null', null],
    ['no intent', { started_ts: 1, ended_ts: 2 }],
    ['an unknown intent', { ...ended, intent: 'hologram' }],
    ['no end', { intent: 'video', started_ts: 1 }],
    ['an end that is not a date', { ...ended, ended_ts: '61000' }],
    ['an answer that is not a date', { ...ended, answered_ts: 'now' }],
    ['an answer after the end', { ...ended, answered_ts: 99_000 }]
  ])('is no call line: %s', (_name, content) => {
    expect(toCallLine(content, false)).toBeNull()
  })
})
