import type * as app from '../../lib/spellClient'

export const misspelledWords: typeof app.misspelledWords = async () => new Set<string>()

export const spellSuggestions: typeof app.spellSuggestions = async () => []
