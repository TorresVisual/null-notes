import { create } from 'zustand'

interface LightboxState {
  close: (() => void) | null
}

// The open image overlay lives in an editor node view; this lets mobile's
// system Back close it.
export const useLightboxStore = create<LightboxState>(() => ({ close: null }))
