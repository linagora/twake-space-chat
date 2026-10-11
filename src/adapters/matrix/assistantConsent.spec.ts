import { buildAnswerContent, readAnswers } from './assistantConsent'

const A = '@bot_anna:twake.app'
const B = '@bot_bob:twake.app'

describe('readAnswers', () => {
  it('reads one answer per assistant, dated no later than the event', () => {
    expect(
      readAnswers(
        {
          answers: {
            [A]: { accepted: true, ts: 10 },
            [B]: { accepted: false, ts: 99 }
          },
          assistant_id: B,
          accepted: false,
          ts: 99
        },
        50
      )
    ).toEqual([
      { assistantId: A, accepted: true, at: 10 },
      { assistantId: B, accepted: false, at: 50 }
    ])
  })

  it('dates the answer just given, without ts, by its event', () => {
    expect(readAnswers({ answers: { [A]: { accepted: true } } }, 50)).toEqual([
      { assistantId: A, accepted: true, at: 50 }
    ])
  })

  it('reads the single answer of before', () => {
    expect(readAnswers({ assistant_id: A, accepted: true, ts: 1 }, 40)).toEqual(
      [{ assistantId: A, accepted: true, at: 40 }]
    )
  })

  it('ignores what is not an answer, as the harness does', () => {
    expect(
      readAnswers({ answers: { [A]: { accepted: 'yes', ts: 1 } } }, 5)
    ).toEqual([])
    // A list holds no answer, whatever the fields of before say
    expect(
      readAnswers({ answers: [], assistant_id: A, accepted: true }, 5)
    ).toEqual([])
  })
})

describe('buildAnswerContent', () => {
  it('keeps the yes to one assistant when answering another', () => {
    const first = buildAnswerContent([], A, true, 100)
    const second = buildAnswerContent(readAnswers(first, 110), B, true, 200)
    expect(readAnswers(second, 210)).toEqual([
      { assistantId: A, accepted: true, at: 110 },
      { assistantId: B, accepted: true, at: 210 }
    ])
    // The fields of before name the answer just given
    expect(second).toMatchObject({ assistant_id: B, accepted: true, ts: 200 })
  })

  it('carries the single answer of before into the map', () => {
    const before = readAnswers({ assistant_id: A, accepted: true, ts: 1 }, 40)
    expect(readAnswers(buildAnswerContent(before, B, false, 60), 70)).toEqual([
      { assistantId: A, accepted: true, at: 40 },
      { assistantId: B, accepted: false, at: 70 }
    ])
  })

  it('leaves the date of the answer to the server, whatever the clock', () => {
    // A clock an hour behind still dates the answer by its event
    const content = buildAnswerContent([], A, true, 1_000 - 3_600_000)
    expect(content.answers).toEqual({ [A]: { accepted: true } })
    expect(readAnswers(content, 1_000)).toEqual([
      { assistantId: A, accepted: true, at: 1_000 }
    ])
  })

  it('keeps any key as an answer of its own', () => {
    const content = buildAnswerContent([], '__proto__', false, 1)
    expect(Object.keys(content.answers as object)).toEqual(['__proto__'])
  })
})
