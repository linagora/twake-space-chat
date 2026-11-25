import { type MouseEvent } from 'react'

/**
 * A click that asks for a new tab or window: always left to the browser.
 *
 * Used by: RichText, EmailLinks, MeetingCard.
 */
export const modifiedClick = (event: MouseEvent): boolean =>
  event.button !== 0 ||
  event.metaKey ||
  event.ctrlKey ||
  event.shiftKey ||
  event.altKey
