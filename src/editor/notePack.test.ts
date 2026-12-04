import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openNote } from './blockSourceHarness'
import { roundTrip } from './extensions/roundTripHarness'

const EXAMPLES = join(__dirname, '../../src-tauri/prompts/note-pack/examples')

describe('AI prompt pack examples', () => {
  const files = readdirSync(EXAMPLES).filter((name) => name.endsWith('.md'))
  it('has an example', () => expect(files.length).toBeGreaterThan(0))
  it.each(files)('%s is stable after a save round-trip', (name) => {
    const source = readFileSync(join(EXAMPLES, name), 'utf-8')
    const once = roundTrip(source)
    expect(roundTrip(once)).toBe(once)
    expect(openNote(source).save()).toBe(source)
  })
})
