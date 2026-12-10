// What the forms of other Twake apps shown as intents (Calendar, Tasks) do
// around them: sign in first, and, when the app cannot show itself in Chat,
// a tab of that app.
import { type MeetingScheduler } from '@/application/ports/MeetingScheduler'

/**
 * Signs in to the Twake SSO as the Drive picker does (hidden frame, then
 * popup), then `onSignedIn`; a refused sign-in (popup blocked or closed), or
 * a page still signed out after it, goes to `onFailed`. The sign-in is asked
 * synchronously, so call it within the click: a popup opened after an await
 * is blocked by the browser. Used by: useScheduleMeeting, useMeetingAnswer,
 * useCreateTask.
 */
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

/**
 * A tab of the app, opened now and sent to `url` once known: a tab opened
 * after a request, or without a click of the user, is blocked. A refused
 * one goes to `onRefused` with its address. Used by: useScheduleMeeting,
 * useMeetingAnswer, useCreateTask.
 */
export function openTab(
  url: Promise<string>,
  onRefused: (url: string) => void
): void {
  // Not `noopener`: the browser would then answer null, refused or not
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  void url.then(address => {
    if (tab) tab.location.href = address
    else onRefused(address)
    return address
  })
}
