import { openStreetMapUrl, parseGeoUri } from './location'

describe('parseGeoUri', () => {
  it('reads the latitude and longitude, altitude and parameters ignored', () => {
    expect(parseGeoUri('geo:48.8566,2.3522')).toEqual({
      lat: 48.8566,
      lon: 2.3522
    })
    expect(parseGeoUri('geo:-33,151.2,10;u=35')).toEqual({
      lat: -33,
      lon: 151.2
    })
  })

  it('rejects garbage and out-of-range places', () => {
    for (const uri of [
      'geo:abc,def',
      'geo:91,0',
      'geo:0,181',
      'http://x',
      '',
      null,
      5
    ]) {
      expect(parseGeoUri(uri)).toBe(null)
    }
  })
})

describe('openStreetMapUrl', () => {
  it('points at the place on openstreetmap.org', () => {
    expect(openStreetMapUrl({ lat: 48.85, lon: 2.35 })).toBe(
      'https://www.openstreetmap.org/?mlat=48.85&mlon=2.35#map=16/48.85/2.35'
    )
  })
})
