// Route (a): built-in implementations that emit {line, vars} after each pseudocode line.
// Line numbers are 1-based indices into ALGOS[].pseudo.
const rec = () => {
  const t = [];
  return { t, s: (line, vars) => t.push({ line, vars: structuredClone(vars) }) };
};

export const REF = {
  BinarySearch({ A, n, x }) {
    const { t, s } = rec();
    let left, right, mid;
    const v = (e) => ({ A, n, x, left, right, mid, ...e });
    left = 1; s(2, v());
    right = n; s(3, v());
    for (;;) {
      s(4, v());
      if (!(left <= right)) break;
      mid = Math.floor((left + right) / 2); s(5, v());
      s(6, v());
      if (A[mid - 1] === x) { s(7, v({ return: mid })); return t; }
      s(8, v());
      if (A[mid - 1] < x) { left = mid + 1; s(9, v()); }
      else { right = mid - 1; s(11, v()); }
    }
    s(12, v({ return: 'not found' }));
    return t;
  },
  BubbleSort({ A, n }) {
    const { t, s } = rec();
    let i, j;
    const v = () => ({ A, n, i, j });
    for (i = 1; i <= n - 1; i++) {
      s(2, v());
      for (j = 1; j <= n - i; j++) {
        s(3, v());
        s(4, v());
        if (A[j - 1] > A[j]) { [A[j - 1], A[j]] = [A[j], A[j - 1]]; s(5, v()); }
      }
    }
    return t;
  },
  InsertionSort({ A, n }) {
    const { t, s } = rec();
    let i, key, j;
    const v = () => ({ A, n, i, key, j });
    for (i = 2; i <= n; i++) {
      s(2, v());
      key = A[i - 1]; s(3, v());
      j = i - 1; s(4, v());
      for (;;) {
        s(5, v());
        if (!(j >= 1 && A[j - 1] > key)) break;
        A[j] = A[j - 1]; s(6, v());
        j = j - 1; s(7, v());
      }
      A[j] = key; s(8, v());
    }
    return t;
  },
  MergeSort({ A, n }) {
    const { t, s } = rec();
    const merge = (lo, mid, hi) => {
      const L = A.slice(lo - 1, mid);
      s(9, { A, n, lo, mid, hi, L });
      const R = A.slice(mid, hi);
      s(10, { A, n, lo, mid, hi, L, R });
      let i = 1, j = 1, k;
      s(11, { A, n, lo, mid, hi, L, R, i });
      s(12, { A, n, lo, mid, hi, L, R, i, j });
      for (k = lo; k <= hi; k++) {
        const v = () => ({ A, n, lo, mid, hi, L, R, i, j, k });
        s(13, v());
        s(14, v());
        if (j > R.length || (i <= L.length && L[i - 1] <= R[j - 1])) {
          A[k - 1] = L[i - 1]; s(15, v());
          i++; s(16, v());
        } else {
          A[k - 1] = R[j - 1]; s(18, v());
          j++; s(19, v());
        }
      }
    };
    const sort = (lo, hi) => {
      s(2, { A, n, lo, hi });
      if (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        s(3, { A, n, lo, hi, mid });
        sort(lo, mid); s(4, { A, n, lo, hi, mid });
        sort(mid + 1, hi); s(5, { A, n, lo, hi, mid });
        merge(lo, mid, hi); s(6, { A, n, lo, hi, mid });
      }
    };
    sort(1, n);
    return t;
  },
  QuickSort({ A, n }) {
    const { t, s } = rec();
    const part = (lo, hi) => {
      const pivot = A[hi - 1];
      s(8, { A, n, lo, hi, pivot });
      let i = lo - 1;
      s(9, { A, n, lo, hi, pivot, i });
      for (let j = lo; j <= hi - 1; j++) {
        const v = () => ({ A, n, lo, hi, pivot, i, j });
        s(10, v());
        s(11, v());
        if (A[j - 1] <= pivot) {
          i++; s(12, v());
          [A[i - 1], A[j - 1]] = [A[j - 1], A[i - 1]]; s(13, v());
        }
      }
      [A[i], A[hi - 1]] = [A[hi - 1], A[i]];
      s(14, { A, n, lo, hi, pivot, i });
      s(15, { A, n, lo, hi, pivot, i, return: i + 1 });
      return i + 1;
    };
    const sort = (lo, hi) => {
      s(2, { A, n, lo, hi });
      if (lo < hi) {
        const p = part(lo, hi);
        s(3, { A, n, lo, hi, p });
        sort(lo, p - 1); s(4, { A, n, lo, hi, p });
        sort(p + 1, hi); s(5, { A, n, lo, hi, p });
      }
    };
    sort(1, n);
    return t;
  },
  BFS({ n, s: src, Adj }) {
    const { t, s } = rec();
    const dist = Array(n).fill(Infinity);
    for (let v = 1; v <= n; v++) { s(2, { n, s: src, v, dist }); s(3, { n, s: src, v, dist }); }
    dist[src - 1] = 0; s(4, { n, s: src, dist });
    const Q = []; s(5, { n, s: src, dist, Q });
    Q.push(src); s(6, { n, s: src, dist, Q });
    for (;;) {
      s(7, { n, s: src, dist, Q });
      if (!Q.length) break;
      const u = Q.shift(); s(8, { n, s: src, dist, Q, u });
      for (const v of Adj[u - 1]) {
        s(9, { n, s: src, dist, Q, u, v });
        s(10, { n, s: src, dist, Q, u, v });
        if (dist[v - 1] === Infinity) {
          dist[v - 1] = dist[u - 1] + 1; s(11, { n, s: src, dist, Q, u, v });
          Q.push(v); s(12, { n, s: src, dist, Q, u, v });
        }
      }
    }
    return t;
  },
  DFS({ n, s: src, Adj }) {
    const { t, s } = rec();
    const visited = Array(n).fill(false); s(2, { n, s: src, visited });
    const order = []; s(3, { n, s: src, visited, order });
    const visit = (u) => {
      visited[u - 1] = true; s(7, { n, s: src, visited, order, u });
      order.push(u); s(8, { n, s: src, visited, order, u });
      for (const v of Adj[u - 1]) {
        s(9, { n, s: src, visited, order, u, v });
        s(10, { n, s: src, visited, order, u, v });
        if (!visited[v - 1]) { visit(v); s(11, { n, s: src, visited, order, u, v }); }
      }
    };
    visit(src); s(4, { n, s: src, visited, order });
    return t;
  },
  Dijkstra({ n, s: src, Adj }) {
    const { t, s } = rec();
    const dist = Array(n).fill(Infinity);
    const done = Array(n).fill(false);
    for (let v = 1; v <= n; v++) { s(2, { n, s: src, v, dist }); s(3, { n, s: src, v, dist }); s(4, { n, s: src, v, dist, done }); }
    dist[src - 1] = 0; s(5, { n, s: src, dist, done });
    for (;;) {
      const open = [...Array(n).keys()].filter((i) => !done[i] && dist[i] < Infinity);
      s(6, { n, s: src, dist, done });
      if (!open.length) break;
      const u = open.reduce((a, b) => (dist[b] < dist[a] ? b : a)) + 1;
      s(7, { n, s: src, dist, done, u });
      done[u - 1] = true; s(8, { n, s: src, dist, done, u });
      for (const [v, w] of Adj[u - 1]) {
        s(9, { n, s: src, dist, done, u, v });
        s(10, { n, s: src, dist, done, u, v });
        if (dist[u - 1] + w < dist[v - 1]) { dist[v - 1] = dist[u - 1] + w; s(11, { n, s: src, dist, done, u, v }); }
      }
    }
    return t;
  },
};
