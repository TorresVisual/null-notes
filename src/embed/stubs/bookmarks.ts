import type * as app from '../../store/bookmarks'

type Bookmarks = ReturnType<typeof app.useBookmarksStore.getState>

// Only what the workspace store calls.
export const useBookmarksStore = {
  getState: (): Pick<Bookmarks, 'rewritePrefix'> => ({ rewritePrefix: () => {} }),
}
