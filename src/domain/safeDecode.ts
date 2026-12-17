import { ignoreExpected } from './expected'
export function safeDecode(text: string): string | null {
  try {
    return decodeURIComponent(text)
  } catch (error) {
    ignoreExpected(error, 'a broken escape names nothing')
    return null
  }
}
