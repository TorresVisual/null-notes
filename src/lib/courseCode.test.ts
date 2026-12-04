import { describe, it, expect } from 'vitest'
import { createLowlight, common } from 'lowlight'
import { courseCodeLanguage, tagFences, toggledCodeLanguage } from './courseCode'
import { RUNNABLE_LANGUAGES } from '../editor/extensions/CodeBlockRun'
import { FORMATTABLE_LANGUAGES } from './codeFormat'
import { pseudocodeLanguage } from '../editor/extensions/pseudocodeLanguage'

describe('tagFences', () => {
  it('tags a bare fence and leaves tagged ones alone', () => {
    const md = '```\nx\n```\n\n```python\ny\n```\n'
    expect(tagFences(md, 'pseudocode')).toBe('```pseudocode\nx\n```\n\n```python\ny\n```\n')
  })

  it('does not mistake a closing fence or fence-like text inside a block for an opener', () => {
    const md = '````\n```\ninner\n```\n````\n\n~~~\nz\n~~~\n'
    expect(tagFences(md, 'pseudocode')).toBe('````pseudocode\n```\ninner\n```\n````\n\n~~~pseudocode\nz\n~~~\n')
  })

  it('is idempotent', () => {
    const once = tagFences('```\nx\n```\n', 'pseudocode')
    expect(tagFences(once, 'pseudocode')).toBe(once)
  })

  it('round-trips: the tag survives parse and the body is untouched', () => {
    const lowlight = createLowlight(common)
    lowlight.register({ pseudocode: pseudocodeLanguage })
    const body = 'for i = 1 to n do\n  print(i)'
    const tagged = tagFences('```\n' + body + '\n```\n', 'pseudocode')
    const match = /^```(\S*)\n([\s\S]*?)\n```$/m.exec(tagged)
    expect(match?.[1]).toBe('pseudocode')
    expect(match?.[2]).toBe(body)
    expect(lowlight.registered(match?.[1] ?? '')).toBe(true)
  })
})

describe('courseCodeLanguage', () => {
  const courses = [{ path: '/ws/C', codeLanguage: 'python' }, { path: '/ws/C/Sub', codeLanguage: 'java' }]

  it('uses the nearest course', () => {
    expect(courseCodeLanguage(courses, '/ws/C/Sub/a.md')).toBe('java')
    expect(courseCodeLanguage(courses, '/ws/C/a.md')).toBe('python')
  })

  it('is null outside a course', () => {
    expect(courseCodeLanguage(courses, '/ws/Other/a.md')).toBeNull()
    expect(courseCodeLanguage(courses, '/ws/CC/a.md')).toBeNull()
  })
})

describe('toggledCodeLanguage', () => {
  it('flips between pseudocode and the course language', () => {
    expect(toggledCodeLanguage('pseudocode', 'python')).toBe('python')
    expect(toggledCodeLanguage('python', 'python')).toBe('pseudocode')
    expect(toggledCodeLanguage(null, 'python')).toBe('pseudocode')
  })
})

describe('pseudocode is inert', () => {
  it('is neither runnable nor formattable', () => {
    expect(RUNNABLE_LANGUAGES.has('pseudocode')).toBe(false)
    expect(FORMATTABLE_LANGUAGES.has('pseudocode')).toBe(false)
  })
})
