import { useState } from 'react'
import { NavigationType, useLocation, useNavigationType } from 'react-router'

/**
 * What led to the address: a press or Back gives a new key, even to the same
 * message. A write that replaces the address (`call=start`, `search=1`) keeps
 * it, so a message linked there is not scrolled to again.
 */
export function useLinkKey(): string {
  const { key } = useLocation()
  const navigationType = useNavigationType()
  const [linkKey, setLinkKey] = useState(key)
  // State, not a ref: a render of the router's transition may never commit
  if (navigationType !== NavigationType.Replace && key !== linkKey) {
    setLinkKey(key)
  }
  return linkKey
}
