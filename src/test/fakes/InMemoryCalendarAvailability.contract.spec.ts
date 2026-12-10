import { describeCalendarAvailabilityContract } from '@/application/ports/contracts/CalendarAvailability.contract'

import { InMemoryCalendarAvailability } from './InMemoryCalendarAvailability'

describe('InMemoryCalendarAvailability', () => {
  describeCalendarAvailabilityContract(() => {
    const fake = new InMemoryCalendarAvailability()
    return Promise.resolve({
      port: fake,
      setBusy: (email, blocks) => {
        fake.setBusy(email, blocks)
      },
      breakService: () => {
        fake.breakService()
      }
    })
  })
})
