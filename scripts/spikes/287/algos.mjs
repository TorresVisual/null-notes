const numbered = (s) => s.trim().split('\n');
const sortedA = (g) => JSON.stringify([...g.A].sort((a, b) => a - b));
const ARR = () => [5, 2, 9, 1, 5, 6, 3, 8];
const sortCheck = (v, g) => JSON.stringify(v.A) === sortedA(g);
const ADJ = () => [[2, 3], [4], [4, 5], [6], [6], []];
const WADJ = () => [
  [[2, 7], [3, 9], [6, 14]],
  [[1, 7], [3, 10], [4, 15]],
  [[1, 9], [2, 10], [4, 11], [6, 2]],
  [[2, 15], [3, 11], [5, 6]],
  [[4, 6], [6, 9]],
  [[1, 14], [3, 2], [5, 9]],
];

export const ALGOS = [
  {
    name: 'BinarySearch',
    entry: 'BinarySearch(A, x)',
    globals: () => ({ A: [2, 5, 8, 12, 16, 23, 38, 56, 72, 91], n: 10, x: 23 }),
    check: (v) => v.return === 6,
    pseudo: numbered(`
Algorithm BinarySearch(A[1..n], x)
  left ← 1
  right ← n
  while left ≤ right do
    mid ← ⌊(left + right) / 2⌋
    if A[mid] = x then
      return mid
    else if A[mid] < x then
      left ← mid + 1
    else
      right ← mid - 1
  return "not found"
`),
  },
  {
    name: 'BubbleSort',
    entry: 'BubbleSort(A)',
    globals: () => ({ A: ARR(), n: 8 }),
    check: sortCheck,
    pseudo: numbered(`
Algorithm BubbleSort(A[1..n])
  for i ← 1 to n - 1 do
    for j ← 1 to n - i do
      if A[j] > A[j + 1] then
        swap A[j] and A[j + 1]
`),
  },
  {
    name: 'InsertionSort',
    entry: 'InsertionSort(A)',
    globals: () => ({ A: ARR(), n: 8 }),
    check: sortCheck,
    pseudo: numbered(`
Algorithm InsertionSort(A[1..n])
  for i ← 2 to n do
    key ← A[i]
    j ← i - 1
    while j ≥ 1 and A[j] > key do
      A[j + 1] ← A[j]
      j ← j - 1
    A[j + 1] ← key
`),
  },
  {
    name: 'MergeSort',
    entry: 'MergeSort(A, 1, n)',
    globals: () => ({ A: ARR(), n: 8 }),
    check: sortCheck,
    pseudo: numbered(`
Algorithm MergeSort(A, lo, hi)
  if lo < hi then
    mid ← ⌊(lo + hi) / 2⌋
    MergeSort(A, lo, mid)
    MergeSort(A, mid + 1, hi)
    Merge(A, lo, mid, hi)

Algorithm Merge(A, lo, mid, hi)
  L ← copy of A[lo..mid]
  R ← copy of A[mid+1..hi]
  i ← 1
  j ← 1
  for k ← lo to hi do
    if j > |R| or (i ≤ |L| and L[i] ≤ R[j]) then
      A[k] ← L[i]
      i ← i + 1
    else
      A[k] ← R[j]
      j ← j + 1
`),
  },
  {
    name: 'QuickSort',
    entry: 'QuickSort(A, 1, n)',
    globals: () => ({ A: ARR(), n: 8 }),
    check: sortCheck,
    pseudo: numbered(`
Algorithm QuickSort(A, lo, hi)
  if lo < hi then
    p ← Partition(A, lo, hi)
    QuickSort(A, lo, p - 1)
    QuickSort(A, p + 1, hi)

Algorithm Partition(A, lo, hi)
  pivot ← A[hi]
  i ← lo - 1
  for j ← lo to hi - 1 do
    if A[j] ≤ pivot then
      i ← i + 1
      swap A[i] and A[j]
  swap A[i + 1] and A[hi]
  return i + 1
`),
  },
  {
    name: 'BFS',
    entry: 'BFS(G, s)',
    globals: () => ({ G: 'G', n: 6, s: 1, Adj: ADJ() }),
    check: (v) => JSON.stringify(v.dist) === '[0,1,1,2,2,3]',
    pseudo: numbered(`
Algorithm BFS(G, s)
  for each vertex v in G do
    dist[v] ← ∞
  dist[s] ← 0
  Q ← empty queue
  enqueue(Q, s)
  while Q is not empty do
    u ← dequeue(Q)
    for each v in Adj[u] do
      if dist[v] = ∞ then
        dist[v] ← dist[u] + 1
        enqueue(Q, v)
`),
  },
  {
    name: 'DFS',
    entry: 'DFS(G, s)',
    globals: () => ({ G: 'G', n: 6, s: 1, Adj: ADJ() }),
    check: (v) => JSON.stringify(v.order) === '[1,2,4,6,3,5]',
    pseudo: numbered(`
Algorithm DFS(G, s)
  visited[1..n] ← false
  order ← empty list
  Visit(s)

Algorithm Visit(u)
  visited[u] ← true
  append u to order
  for each v in Adj[u] do
    if not visited[v] then
      Visit(v)
`),
  },
  {
    name: 'Dijkstra',
    entry: 'Dijkstra(G, w, s)',
    globals: () => ({ G: 'G', w: 'w', n: 6, s: 1, Adj: WADJ() }),
    check: (v) => JSON.stringify(v.dist) === '[0,7,9,20,20,11]',
    pseudo: numbered(`
Algorithm Dijkstra(G, w, s)
  for each vertex v in G do
    dist[v] ← ∞
    done[v] ← false
  dist[s] ← 0
  while there is a vertex not done with dist < ∞ do
    u ← vertex not done with minimum dist
    done[u] ← true
    for each edge (u, v) in G do
      if dist[u] + w(u, v) < dist[v] then
        dist[v] ← dist[u] + w(u, v)
`),
  },
];

export const normalise = (x) =>
  JSON.parse(JSON.stringify(x, (_, v) => (v === Infinity || v === 'inf' ? null : v)));
