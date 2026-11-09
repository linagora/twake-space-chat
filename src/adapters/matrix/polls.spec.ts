import {
  buildPollEdit,
  buildPollEnd,
  buildPollResponse,
  buildPollStart,
  readPollAnswers,
  readPollStart
} from './polls'

describe('readPollStart', () => {
  it('reads the unstable poll Element sends', () => {
    expect(
      readPollStart({
        'org.matrix.msc3381.poll.start': {
          question: { 'org.matrix.msc1767.text': 'Lunch?' },
          kind: 'org.matrix.msc3381.poll.undisclosed',
          max_selections: 1,
          answers: [
            { id: 'a', 'org.matrix.msc1767.text': 'Pizza' },
            { id: 'b', 'org.matrix.msc1767.text': 'Sushi' }
          ]
        }
      })
    ).toEqual({
      question: 'Lunch?',
      answers: [
        { id: 'a', text: 'Pizza' },
        { id: 'b', text: 'Sushi' }
      ],
      maxSelections: 1,
      isDisclosed: false,
      isAnonymous: false
    })
  })

  it('reads the stable names of the spec', () => {
    expect(
      readPollStart({
        'm.poll': {
          question: { 'm.text': [{ body: 'Lunch?' }] },
          kind: 'm.disclosed',
          max_selections: 1,
          answers: [{ 'm.id': 'a', 'm.text': [{ body: 'Pizza' }] }]
        }
      })
    ).toEqual({
      question: 'Lunch?',
      answers: [{ id: 'a', text: 'Pizza' }],
      maxSelections: 1,
      isDisclosed: true,
      isAnonymous: false
    })
  })

  it('is null for a content that is not a poll', () => {
    expect(readPollStart({ body: 'hello' })).toBeNull()
  })

  it('reads back what the app sends', () => {
    let next = 0
    const content = buildPollStart(
      'Lunch?',
      ['Pizza', 'Sushi'],
      2,
      true,
      () => {
        next += 1
        return `id${String(next)}`
      }
    )

    expect(readPollStart(content)).toEqual({
      question: 'Lunch?',
      answers: [
        { id: 'id1', text: 'Pizza' },
        { id: 'id2', text: 'Sushi' }
      ],
      maxSelections: 2,
      isDisclosed: true,
      isAnonymous: true
    })
    expect(content['org.matrix.msc1767.text']).toBe(
      'Lunch?\n1. Pizza\n2. Sushi'
    )
  })
})

describe('readPollAnswers', () => {
  it('reads a response under either name', () => {
    expect(readPollAnswers(buildPollResponse('$poll', ['a', 'b']))).toEqual([
      'a',
      'b'
    ])
    expect(readPollAnswers({ 'm.selections': ['b', 3] })).toEqual(['b'])
  })
})

describe('buildPollEnd', () => {
  it('refers to the poll it ends', () => {
    expect(buildPollEnd('$poll')).toMatchObject({
      'm.relates_to': { rel_type: 'm.reference', event_id: '$poll' },
      'org.matrix.msc3381.poll.end': {}
    })
  })
})

describe('buildPollEdit', () => {
  it('is a poll start replacing the poll, its new content the same', () => {
    const edit = buildPollEdit(
      '$poll',
      'Dinner?',
      ['Pizza', 'Sushi'],
      1,
      false,
      () => 'id'
    )
    expect(edit['m.relates_to']).toEqual({
      rel_type: 'm.replace',
      event_id: '$poll'
    })
    const newContent = edit['m.new_content'] as Record<string, unknown>
    expect(readPollStart(newContent)?.question).toBe('Dinner?')
    expect(readPollStart(edit)?.answers).toHaveLength(2)
  })
})

// Emil skills audit (break-ui, report E #12), asked by Clément, 2026-11-09:
// MSC3381 allows 20 answers at most; a poll of another client with 150
// shows its first 20, never a wall of 150 buttons (Dxxx).
describe('readPollStart, a poll with too many answers', () => {
  const pollWith = (count: number): Record<string, unknown> => ({
    'org.matrix.msc3381.poll.start': {
      question: { 'org.matrix.msc1767.text': 'Which day?' },
      kind: 'org.matrix.msc3381.poll.disclosed',
      max_selections: 1,
      answers: Array.from({ length: count }, (_, index) => ({
        id: `a${String(index)}`,
        'org.matrix.msc1767.text': `Day ${String(index + 1)}`
      }))
    }
  })

  it('shows the first 20 answers of a poll that has 150', () => {
    const answers = readPollStart(pollWith(150))?.answers ?? []

    expect(answers).toHaveLength(20)
    expect(answers[0]?.text).toBe('Day 1')
    expect(answers[19]?.text).toBe('Day 20')
  })

  it('shows every answer of a poll of 20', () => {
    expect(readPollStart(pollWith(20))?.answers).toHaveLength(20)
  })
})
