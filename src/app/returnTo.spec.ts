import { toLocalPath } from './returnTo'

describe('toLocalPath', () => {
  it('keeps a path of the app, with its query', () => {
    expect(toLocalPath('/rooms/!a:t?thread=$b')).toBe('/rooms/!a:t?thread=$b')
  })

  it('goes home for what the browser would read as another origin', () => {
    expect(toLocalPath('//rooms/!a:t')).toBe('/')
    expect(toLocalPath('//evil.example/x')).toBe('/')
    expect(toLocalPath('https://evil.example/')).toBe('/')
    expect(toLocalPath(null)).toBe('/')
  })
})
