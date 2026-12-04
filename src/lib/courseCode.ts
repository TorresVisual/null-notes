const FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/

// Only an opening fence with no info string is tagged; code inside a fence is
// never scanned, so a fence-like line in a code block is left alone.
export function tagFences(markdown: string, language: string): string {
  let open: { char: string; length: number } | null = null
  return markdown
    .split('\n')
    .map((line) => {
      const m = FENCE.exec(line)
      if (!m) return line
      const [, indent = '', fence = '', rest = ''] = m
      if (open) {
        if (fence[0] === open.char && fence.length >= open.length && rest.trim() === '') open = null
        return line
      }
      open = { char: fence[0] ?? '`', length: fence.length }
      return rest.trim() === '' ? `${indent}${fence}${language}` : line
    })
    .join('\n')
}

export function courseCodeLanguage(
  courses: { path: string; codeLanguage: string }[],
  notePath: string,
): string | null {
  const inside = courses.filter((c) => notePath.startsWith(c.path + '/') || notePath.startsWith(c.path + '\\'))
  const nearest = inside.sort((a, b) => b.path.length - a.path.length)[0]
  return nearest?.codeLanguage ?? null
}

export function toggledCodeLanguage(current: string | null, courseLanguage: string): string {
  return current === 'pseudocode' ? courseLanguage : 'pseudocode'
}
