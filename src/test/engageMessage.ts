import { act, fireEvent } from '@testing-library/react'

export function hoverOn(element: HTMLElement): void {
  act(() => {
    fireEvent.pointerOver(element)
    fireEvent.pointerEnter(element)
    fireEvent.mouseOver(element)
    fireEvent.mouseEnter(element)
    fireEvent.mouseMove(element)
  })
}

export function hoverOff(element: HTMLElement): void {
  act(() => {
    fireEvent.pointerMove(element)
    fireEvent.pointerOut(element, { relatedTarget: document.body })
    fireEvent.pointerLeave(element, { relatedTarget: document.body })
    fireEvent.mouseOut(element, { relatedTarget: document.body })
    fireEvent.mouseLeave(element, { relatedTarget: document.body })
  })
}

export const present = <T>(element: T | null | undefined): T => {
  if (element === null || element === undefined)
    throw new Error('element missing')
  return element
}
