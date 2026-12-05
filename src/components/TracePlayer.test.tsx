import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TracePlayer } from './TracePlayer'

const frames = [
  { line: 1, vars: { i: 0 } },
  { line: 2, vars: { i: 1 } },
]

describe('TracePlayer predict mode', () => {
  it('scores a guess against the next frame and logs it', () => {
    const onPredict = vi.fn()
    render(<TracePlayer code={'a\nb'} frames={frames} map={{}} onPredict={onPredict} />)
    fireEvent.click(screen.getByRole('button', { name: 'Predict' }))
    fireEvent.change(screen.getByLabelText('Predict i'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByRole('status').textContent).toBe('100% correct')
    expect(onPredict).toHaveBeenCalledWith(0, '{"i":"1"}', 1)
  })

  it('has no predict button without a logger', () => {
    render(<TracePlayer code="a" frames={frames} map={{}} />)
    expect(screen.queryByRole('button', { name: 'Predict' })).toBeNull()
  })
})
