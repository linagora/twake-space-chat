import { describeMeetingTime, describePeople } from './meetingTime'

const NOW = new Date(2026, 9, 14, 20, 0).getTime()
const at = (day: number, hour: number, minute = 0): number =>
  new Date(2026, 9, day, hour, minute).getTime()

describe('describeMeetingTime', () => {
  it('names tomorrow and gives the hours', () => {
    expect(describeMeetingTime(at(15, 8), at(15, 8, 30), NOW, 'en')).toMatch(
      /^tomorrow 8:00.AM.8:30.AM$/
    )
    expect(describeMeetingTime(at(15, 8), at(15, 8, 30), NOW, 'fr')).toMatch(
      /^demain 8:00.8:30$/
    )
  })

  it('gives the date of a day further away', () => {
    expect(describeMeetingTime(at(20, 14), at(20, 15), NOW, 'en')).toMatch(
      /^Tue, Oct 20 2:00/
    )
  })
})

describe('describePeople', () => {
  it('names one or two, counts the others', () => {
    expect(describePeople([])).toBe('')
    expect(describePeople(['Michel'])).toBe('Michel')
    expect(describePeople(['Michel', 'Paul'])).toBe('Michel, Paul')
    expect(describePeople(['Michel', 'Paul', 'Anne'])).toBe('Michel +2')
  })

  it('counts the people without a name', () => {
    expect(describePeople(['Michel'], 3)).toBe('Michel +2')
    expect(describePeople(['Michel', 'Paul'], 3)).toBe('Michel +2')
    expect(describePeople([], 3)).toBe('')
  })
})
