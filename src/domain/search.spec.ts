import {
  isEmptyFilter,
  matchesFilter,
  type IndexedMessage,
  type SearchFilter
} from './search'

const entry: IndexedMessage = {
  roomId: '!a',
  messageId: '$1',
  senderId: '@pierre:t',
  senderName: 'Pierre',
  text: 'Le budget 2026 Budget.pdf',
  sentAt: 1000,
  hasFile: true
}
const ANY: SearchFilter = {
  query: '',
  senderId: null,
  since: null,
  hasFile: false
}

describe('matchesFilter', () => {
  it('matches every word, without accents or case', () => {
    expect(matchesFilter(entry, { ...ANY, query: 'BUDGET pdf' })).toBe(true)
    expect(matchesFilter(entry, { ...ANY, query: 'budget réunion' })).toBe(
      false
    )
  })

  it('filters by author, date and file', () => {
    expect(matchesFilter(entry, { ...ANY, senderId: '@zoe:t' })).toBe(false)
    expect(matchesFilter(entry, { ...ANY, since: 2000 })).toBe(false)
    expect(
      matchesFilter({ ...entry, hasFile: false }, { ...ANY, hasFile: true })
    ).toBe(false)
    expect(
      matchesFilter(entry, {
        query: 'budget',
        senderId: '@pierre:t',
        since: 500,
        hasFile: true
      })
    ).toBe(true)
  })

  it('treats a filter that asks for nothing as empty', () => {
    expect(isEmptyFilter(ANY)).toBe(true)
    expect(isEmptyFilter({ ...ANY, hasFile: true })).toBe(false)
  })
})
