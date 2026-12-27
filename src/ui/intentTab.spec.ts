/** @jest-environment jsdom */
import { openTab } from './intentTab'

let mockIsTeamsTab = false
jest.mock('@/app/teamsTab', () => ({ isTeamsTab: () => mockIsTeamsTab }))

const CALENDAR = 'https://calendar.twake.test/new'

async function openCalendar(tab: Window | null): Promise<{
  opened: jest.SpyInstance
  refused: string[]
}> {
  const opened = jest.spyOn(window, 'open').mockImplementation(() => tab)
  const refused: string[] = []
  openTab(Promise.resolve(CALENDAR), url => {
    refused.push(url)
  })
  await Promise.resolve()
  return { opened, refused }
}

describe('a tab for another application', () => {
  beforeEach(() => {
    mockIsTeamsTab = false
  })

  it('opens inside the click, then goes to the address', async () => {
    const tab = { opener: window, location: { href: '' } }

    const { refused } = await openCalendar(tab as Window)

    expect(tab).toEqual({ opener: null, location: { href: CALENDAR } })
    expect(refused).toEqual([])
  })

  it('gives the address where the browser refuses it', async () => {
    const { refused } = await openCalendar(null)

    expect(refused).toEqual([CALENDAR])
  })

  it('is never opened from a tab of Teams, which gives the address', async () => {
    mockIsTeamsTab = true

    const { opened, refused } = await openCalendar(null)

    expect(opened).not.toHaveBeenCalled()
    expect(refused).toEqual([CALENDAR])
  })
})
