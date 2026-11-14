import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { CozyIntentCallFrame } from '@/adapters/meet/CozyIntentCallFrame'
import { MeetCallFrame } from '@/adapters/meet/MeetCallFrame'
import { type CallFrame } from '@/application/ports/CallFrame'

interface Options {
  meet: boolean
  workplace: WorkplaceStack | null
  isIntentOn: () => boolean
}

const intentFlag = (isIntentOn: () => boolean): boolean => {
  try {
    return isIntentOn()
    // eslint-disable-next-line no-restricted-syntax -- expected: blocked storage means the flag is off
  } catch {
    return false
  }
}

/** The Cozy intent when Meet, the workplace and the trial flag are there; else the Meet iframe. */
export const pickCallFrame = ({
  meet,
  workplace,
  isIntentOn
}: Options): CallFrame | undefined => {
  if (!meet) return undefined
  return workplace && intentFlag(isIntentOn)
    ? new CozyIntentCallFrame(workplace)
    : new MeetCallFrame()
}
