import { create } from 'zustand'

interface DraftOverrides {
  /** Overridden flag keys per draft note path. */
  byPath: Record<string, string[]>
  set: (path: string, keys: string[]) => void
}

// ponytail: in memory, so a restart forgets them; persist if reviews span sessions.
export const useDraftOverrides = create<DraftOverrides>((set) => ({
  byPath: {},
  set: (path, keys) => set((s) => ({ byPath: { ...s.byPath, [path]: keys } })),
}))
