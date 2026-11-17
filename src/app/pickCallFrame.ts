import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { CozyIntentCallFrame } from '@/adapters/meet/CozyIntentCallFrame'
import { type CallFrame } from '@/application/ports/CallFrame'

interface Options {
  meet: boolean
  workplace: WorkplaceStack | null
}

/** The Cozy intent when Meet and the workplace are there; else the call stays native. */
export const pickCallFrame = ({
  meet,
  workplace
}: Options): CallFrame | undefined =>
  meet && workplace ? new CozyIntentCallFrame(workplace) : undefined
