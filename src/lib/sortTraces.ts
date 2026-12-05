type Emit = (at: string, extra?: Record<string, number[]>) => void
type Line = [label: string | null, text: string]

interface Sort {
  code: Line[]
  run: (a: number[], emit: Emit) => void
}

const at = (a: number[], i: number) => a[i] ?? 0

function swap(a: number[], i: number, j: number) {
  const t = at(a, i)
  a[i] = at(a, j)
  a[j] = t
}

export const SORTS: Record<string, Sort> = {
  bubble: {
    code: [
      ['start', 'bubbleSort(a)'],
      [null, '  for i = n-1 down to 1'],
      [null, '    for j = 0 to i-1'],
      ['compare', '      if a[j] > a[j+1]'],
      ['swap', '        swap a[j], a[j+1]'],
      ['done', '  return a'],
    ],
    run(a, emit) {
      for (let i = a.length - 1; i >= 1; i--) {
        for (let j = 0; j < i; j++) {
          emit('compare', { compare: [j, j + 1] })
          if (at(a, j) > at(a, j + 1)) {
            swap(a, j, j + 1)
            emit('swap', { swap: [j, j + 1] })
          }
        }
      }
    },
  },
  selection: {
    code: [
      ['start', 'selectionSort(a)'],
      [null, '  for i = 0 to n-2'],
      [null, '    m = i'],
      [null, '    for j = i+1 to n-1'],
      ['compare', '      if a[j] < a[m]'],
      [null, '        m = j'],
      ['swap', '    swap a[i], a[m]'],
      ['done', '  return a'],
    ],
    run(a, emit) {
      for (let i = 0; i < a.length - 1; i++) {
        let m = i
        for (let j = i + 1; j < a.length; j++) {
          emit('compare', { compare: [j, m] })
          if (at(a, j) < at(a, m)) m = j
        }
        swap(a, i, m)
        emit('swap', { swap: [i, m] })
      }
    },
  },
  insertion: {
    code: [
      ['start', 'insertionSort(a)'],
      [null, '  for i = 1 to n-1'],
      [null, '    j = i'],
      ['compare', '    while j > 0 and a[j-1] > a[j]'],
      ['swap', '      swap a[j-1], a[j]'],
      [null, '      j = j-1'],
      ['done', '  return a'],
    ],
    run(a, emit) {
      for (let i = 1; i < a.length; i++) {
        for (let j = i; j > 0; j--) {
          emit('compare', { compare: [j - 1, j] })
          if (at(a, j - 1) <= at(a, j)) break
          swap(a, j - 1, j)
          emit('swap', { swap: [j - 1, j] })
        }
      }
    },
  },
  quick: {
    code: [
      ['start', 'quickSort(a, lo, hi)'],
      [null, '  if lo >= hi: return'],
      [null, '  p = a[hi]; i = lo'],
      [null, '  for j = lo to hi-1'],
      ['compare', '    if a[j] < p'],
      ['swap', '      swap a[i], a[j]; i = i+1'],
      ['place', '  swap a[i], a[hi]'],
      [null, '  quickSort(a, lo, i-1)'],
      [null, '  quickSort(a, i+1, hi)'],
      ['done', '  return a'],
    ],
    run(a, emit) {
      const sort = (lo: number, hi: number) => {
        if (lo >= hi) return
        let i = lo
        for (let j = lo; j < hi; j++) {
          emit('compare', { compare: [j, hi] })
          if (at(a, j) < at(a, hi)) {
            swap(a, i, j)
            emit('swap', { swap: [i, j] })
            i++
          }
        }
        swap(a, i, hi)
        emit('place', { swap: [i, hi] })
        sort(lo, i - 1)
        sort(i + 1, hi)
      }
      sort(0, a.length - 1)
    },
  },
}

export function sortSource(name: string, input: number[]): string {
  const sort = SORTS[name]
  if (!sort) throw new Error(`unknown sort: ${name}`)
  const a = [...input]
  const records: unknown[] = [
    { map: Object.fromEntries(sort.code.flatMap(([label], i) => (label ? [[label, i + 1]] : []))) },
    {
      check: [
        { kind: 'permutation', var: 'a' },
        { kind: 'sorted', var: 'a' },
      ],
    },
  ]
  const emit: Emit = (at, extra = {}) => records.push({ at, vars: { a: [...a], ...extra } })
  emit('start')
  sort.run(a, emit)
  emit('done')
  return [sort.code.map(([, text]) => text).join('\n'), '--- trace', ...records.map((r) => JSON.stringify(r))].join('\n')
}
