import { act, fireEvent } from '@testing-library/react'

/**
 * The pointer comes onto an element: every event a browser sends, so that a
 * spec does not depend on the one the screen listens to.
 */
export function hoverOn(element: HTMLElement): void {
  act(() => {
    fireEvent.pointerOver(element)
    fireEvent.pointerEnter(element)
    fireEvent.mouseOver(element)
    fireEvent.mouseEnter(element)
    fireEvent.mouseMove(element)
  })
}

/** The pointer leaves an element for the page around it. */
export function hoverOff(element: HTMLElement): void {
  act(() => {
    fireEvent.pointerMove(element)
    fireEvent.pointerOut(element, { relatedTarget: document.body })
    fireEvent.pointerLeave(element, { relatedTarget: document.body })
    fireEvent.mouseOut(element, { relatedTarget: document.body })
    fireEvent.mouseLeave(element, { relatedTarget: document.body })
  })
}
