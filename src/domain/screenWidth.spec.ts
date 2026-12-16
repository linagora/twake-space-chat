import { widthBucketOf } from './screenWidth'

/*
 * Need of 2026-12-16: product wants to know which composer people choose by
 * screen size, anonymously (D805): only coarse buckets, never exact pixels.
 * 769 is the phone layout limit of the app.
 */
describe('the width bucket of a screen', () => {
  it.each([
    [0, 'under-769'],
    [375, 'under-769'],
    [768, 'under-769'],
    [769, '769-1279'],
    [1024, '769-1279'],
    [1279, '769-1279'],
    [1280, '1280-1679'],
    [1440, '1280-1679'],
    [1679, '1280-1679'],
    [1680, '1680-up'],
    [3840, '1680-up']
  ])('puts %i px in %s', (px, bucket) => {
    expect(widthBucketOf(px)).toBe(bucket)
  })

  it('takes a width that is not a number for the smallest bucket', () => {
    expect(widthBucketOf(NaN)).toBe('under-769')
  })
})
