export function toLocalPath(path: string | null): string {
  return path?.startsWith('/') && !path.startsWith('//') ? path : '/'
}
