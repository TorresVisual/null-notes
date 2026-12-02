import { describe, it, expect } from 'vitest'
import { roundTrip } from './roundTripHarness'

describe('a list mixing bullets and tasks (#194)', () => {
  it.each([
    '- plain\n- [ ] task',
    '- parent\n  - plain\n  - [ ] task',
    '- parent\n  - [ ] task\n  - plain',
    '- [x] done\n- plain\n- [ ] todo',
  ])('reads back as written: %j', (source) => {
    expect(roundTrip(source).trim()).toBe(source)
  })
})
