import type * as app from '../../hooks/useCreateNote'

// An unresolved wiki-link creates nothing in the embed.
export const useCreateNote: typeof app.useCreateNote = () => async () => null
