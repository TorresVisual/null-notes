import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(process.cwd(), 'src-tauri/tests/fixtures/course-workspace/Logic and Computability')

describe('course workspace fixture', () => {
  it('has a marker and two numbered lectures', () => {
    expect(JSON.parse(readFileSync(join(root, '.course.json'), 'utf8')).name).toBe('Logic and Computability')
    const lectures = readdirSync(root)
      .filter((f) => f.endsWith('.md'))
      .filter((f) => /^lecture: \d+$/m.test(readFileSync(join(root, f), 'utf8')))
    expect(lectures).toEqual(['01 Propositional Logic.md', '02 Equivalence Checking.md'])
  })
})
