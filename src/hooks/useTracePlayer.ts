import { useEffect, useReducer } from 'react'
import { initPlayer, playerReducer } from '../lib/tracePlayer'

const FRAME_MS = 800

export function useTracePlayer(count: number) {
  const [state, dispatch] = useReducer(playerReducer, count, initPlayer)

  useEffect(() => {
    dispatch({ type: 'load', count })
  }, [count])

  useEffect(() => {
    if (!state.playing) return
    const id = setInterval(() => dispatch({ type: 'tick' }), FRAME_MS / state.speed)
    return () => clearInterval(id)
  }, [state.playing, state.speed])

  return { state, dispatch }
}
