import { readJwtClaims } from './jwtClaims'

const jwt = (payload: string): string =>
  `header.${Buffer.from(payload).toString('base64url')}.signature`

describe('readJwtClaims', () => {
  it('reads the claims, in the alphabet of URLs too', () => {
    const claims = { exp: 1, video: { room: '???>>>' } }

    expect(jwt(JSON.stringify(claims))).toMatch(/[-_]/)
    expect(readJwtClaims(jwt(JSON.stringify(claims)))).toEqual(claims)
  })

  it.each(['', 'opaque', 'a.b.c', jwt('null'), jwt('"text"')])(
    'reads no claim in %j',
    token => {
      expect(readJwtClaims(token)).toEqual({})
    }
  )
})
