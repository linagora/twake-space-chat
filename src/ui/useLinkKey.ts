import { useState } from 'react'
import { NavigationType, useLocation, useNavigationType } from 'react-router'

export function useLinkKey(): string {
  const { key } = useLocation()
  const navigationType = useNavigationType()
  const [linkKey, setLinkKey] = useState(key)
  if (navigationType !== NavigationType.Replace && key !== linkKey) {
    setLinkKey(key)
  }
  return linkKey
}
