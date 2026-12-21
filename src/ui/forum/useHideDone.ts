import { useState } from 'react'

import { readHideDone, writeHideDone } from '@/app/forumHideDone'

import { useChatApp } from '../chatAppContext'

export function useHideDone(): [boolean, () => void] {
  const { accountKey } = useChatApp()
  const [isOn, setIsOn] = useState(() => readHideDone(accountKey))
  return [
    isOn,
    () => {
      setIsOn(!isOn)
      writeHideDone(accountKey, !isOn)
    }
  ]
}
