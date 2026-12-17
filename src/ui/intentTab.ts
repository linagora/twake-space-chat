import { type MeetingScheduler } from '@/application/ports/MeetingScheduler'

export function signInThenOpen(
  port: Pick<MeetingScheduler, 'signIn' | 'isSignedIn'>,
  onSignedIn: () => void,
  onFailed: () => void
): void {
  void port
    .signIn()
    .then(() => port.isSignedIn())
    .catch(() => false)
    .then(isSignedIn => {
      if (isSignedIn) onSignedIn()
      else onFailed()
      return isSignedIn
    })
}

export function openTab(
  url: Promise<string>,
  onRefused: (url: string) => void
): void {
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  void url.then(address => {
    if (tab) tab.location.href = address
    else onRefused(address)
    return address
  })
}
