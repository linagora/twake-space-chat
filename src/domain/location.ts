export interface Location {
  lat: number
  lon: number
}

const GEO_URI =
  /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,-?\d+(?:\.\d+)?)?(?:;.*)?$/

export function parseGeoUri(uri: unknown): Location | null {
  const [, lat, lon] =
    (typeof uri === 'string' ? GEO_URI.exec(uri) : null) ?? []
  if (lat === undefined || lon === undefined) return null
  const place = { lat: Number(lat), lon: Number(lon) }
  return Math.abs(place.lat) <= 90 && Math.abs(place.lon) <= 180 ? place : null
}

export function openStreetMapUrl({ lat, lon }: Location): string {
  return `https://www.openstreetmap.org/?mlat=${String(lat)}&mlon=${String(lon)}#map=16/${String(lat)}/${String(lon)}`
}
