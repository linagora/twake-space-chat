import { routeTitle } from './routeTitle'

const t = (key: string): string => key

// The tab names Settings and Create, not only Activity and rooms (QA audit A10Y-9)
describe('routeTitle', () => {
  it.each([
    ['/activity', 'activity.title'],
    ['/settings', 'rooms.settings'],
    ['/settings/appearance', 'settings.appearance'],
    ['/settings/security', 'devices.title'],
    ['/new', 'create.hub'],
    ['/new/space', 'create.new.space'],
    ['/new/group', 'create.new.group'],
    ['/rooms/!a:x/new/feed', 'create.new.feed'],
    ['/embed/new/group', 'create.new.group']
  ])('%s is %s', (path, key) => {
    expect(routeTitle(path, t)).toBe(key)
  })

  it('leaves a room to its own name', () => {
    expect(routeTitle('/rooms/!a:x', t)).toBeUndefined()
  })
})
