// StepLang: the restricted language route (b) asks the model to translate pseudocode into.
// Python-like blocks, 1-based arrays, every statement line ends with `# <pseudocode line>`.
const MAX_STEPS = 20000;

const tokenize = (s) => {
  const toks = [];
  const re = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_]\w*)|("[^"]*")|(==|!=|<=|>=|[-+*/<>()[\],]))/y;
  let m;
  while (re.lastIndex < s.length && (m = re.exec(s))) {
    if (m[1] !== undefined) toks.push({ t: 'num', v: Number(m[1]) });
    else if (m[2] !== undefined) toks.push({ t: 'id', v: m[2] });
    else if (m[3] !== undefined) toks.push({ t: 'str', v: m[3].slice(1, -1) });
    else toks.push({ t: 'op', v: m[4] });
  }
  if (re.lastIndex < s.trimEnd().length) throw new Error(`cannot tokenize: ${s}`);
  return toks;
};

const PREC = { or: 1, and: 2, '==': 4, '!=': 4, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6 };

const parseExpr = (src) => {
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i];
  const isOp = (v) => peek() && (peek().t === 'op' || peek().t === 'id') && peek().v === v;
  const expect = (v) => {
    if (!isOp(v)) throw new Error(`expected ${v} in: ${src}`);
    i++;
  };
  const primary = () => {
    const t = toks[i++];
    if (!t) throw new Error(`unexpected end in: ${src}`);
    let node;
    if (t.t === 'num') node = { k: 'lit', v: t.v };
    else if (t.t === 'str') node = { k: 'lit', v: t.v };
    else if (t.t === 'op' && t.v === '(') {
      node = expr(0);
      expect(')');
    } else if (t.t === 'op' && t.v === '[') {
      const items = [];
      while (!isOp(']')) {
        items.push(expr(0));
        if (isOp(',')) i++;
      }
      expect(']');
      node = { k: 'list', items };
    } else if (t.t === 'op' && t.v === '-') node = { k: 'neg', a: primary() };
    else if (t.t === 'id' && t.v === 'not') node = { k: 'not', a: expr(3) };
    else if (t.t === 'id' && t.v === 'true') node = { k: 'lit', v: true };
    else if (t.t === 'id' && t.v === 'false') node = { k: 'lit', v: false };
    else if (t.t === 'id' && t.v === 'inf') node = { k: 'lit', v: Infinity };
    else if (t.t === 'id') node = { k: 'name', v: t.v };
    else throw new Error(`unexpected ${t.v} in: ${src}`);
    for (;;) {
      if (isOp('[')) {
        i++;
        const idx = expr(0);
        expect(']');
        node = { k: 'index', a: node, i: idx };
      } else if (isOp('(') && node.k === 'name') {
        i++;
        const args = [];
        while (!isOp(')')) {
          args.push(expr(0));
          if (isOp(',')) i++;
        }
        expect(')');
        node = { k: 'call', f: node.v, args };
      } else return node;
    }
  };
  const expr = (min) => {
    let left = primary();
    for (;;) {
      const t = peek();
      const p = t && PREC[t.v];
      if (!p || p <= min || (t.t !== 'op' && t.t !== 'id')) return left;
      i++;
      left = { k: 'bin', op: t.v, a: left, b: expr(p) };
    }
  };
  const e = expr(0);
  if (i < toks.length) throw new Error(`trailing tokens in: ${src}`);
  return e;
};

export const parse = (src) => {
  const raw = src.split('\n').filter((l) => l.trim() && !l.trim().startsWith('//'));
  const items = raw.map((l) => {
    const m = l.match(/^(\s*)(.*?)\s*#\s*(\d+)\s*$/);
    const text = (m ? m[2] : l.trim()).replace(/\s+#.*$/, '');
    return { indent: (m ? m[1] : l.match(/^\s*/)[0]).length, text, line: m ? Number(m[3]) : null };
  });
  let pos = 0;
  const block = (indent) => {
    const out = [];
    while (pos < items.length && items[pos].indent === indent) {
      const it = items[pos++];
      const body = () => (pos < items.length && items[pos].indent > indent ? block(items[pos].indent) : []);
      let m;
      if ((m = it.text.match(/^proc\s+(\w+)\s*\((.*)\)\s*:$/)))
        out.push({ k: 'proc', name: m[1], params: m[2].split(',').map((s) => s.trim()).filter(Boolean), body: body() });
      else if ((m = it.text.match(/^global\s+(.*)$/)))
        out.push({ k: 'global', names: m[1].split(',').map((s) => s.trim()), line: it.line });
      else if ((m = it.text.match(/^(if|elif|while)\s+(.*):$/))) {
        const node = { k: m[1], cond: parseExpr(m[2]), line: it.line, body: body() };
        if (m[1] === 'elif') {
          const prev = out[out.length - 1];
          if (!prev || prev.k !== 'if') throw new Error('elif without if');
          prev.chain.push(node);
        } else if (m[1] === 'if') out.push({ ...node, chain: [node] });
        else out.push(node);
      } else if (it.text === 'else:') {
        const prev = out[out.length - 1];
        if (!prev || prev.k !== 'if') throw new Error('else without if');
        prev.chain.push({ k: 'else', body: body() });
      } else if ((m = it.text.match(/^for\s+(\w+)\s*=\s*(.*?)\s+to\s+(.*):$/)))
        out.push({ k: 'for', v: m[1], from: parseExpr(m[2]), to: parseExpr(m[3]), line: it.line, body: body() });
      else if ((m = it.text.match(/^for\s+(\w+)\s+in\s+(.*):$/)))
        out.push({ k: 'foreach', v: m[1], list: parseExpr(m[2]), line: it.line, body: body() });
      else if ((m = it.text.match(/^return(?:\s+(.*))?$/)))
        out.push({ k: 'return', e: m[1] ? parseExpr(m[1]) : null, line: it.line });
      else if ((m = it.text.match(/^([A-Za-z_]\w*)\s*(?:\[(.*?)\])?\s*=(?!=)\s*(.+)$/)))
        out.push({ k: 'assign', name: m[1], idx: m[2] ? parseExpr(m[2]) : null, e: parseExpr(m[3]), line: it.line });
      else out.push({ k: 'exec', e: parseExpr(it.text), line: it.line });
    }
    return out;
  };
  const prog = block(items[0]?.indent ?? 0);
  if (pos < items.length) throw new Error(`bad indentation near: ${items[pos].text}`);
  return prog;
};

const clone = (x) => structuredClone(x);

export const run = (prog, globalsIn, entry) => {
  const procs = Object.fromEntries(prog.filter((n) => n.k === 'proc').map((p) => [p.name, p]));
  const globals = globalsIn;
  const steps = [];
  const frames = [];
  const HIDDEN = new Set(['Adj', 'G', 'w']);
  const record = (line, extra) => {
    if (steps.length >= MAX_STEPS) throw new Error('step limit exceeded (infinite loop?)');
    const f = frames[frames.length - 1];
    const vars = {};
    for (const [k, v] of Object.entries(globals)) if (!HIDDEN.has(k)) vars[k] = clone(v);
    if (f) for (const [k, v] of Object.entries(f.vars)) vars[k] = clone(v);
    if (extra) Object.assign(vars, extra);
    steps.push({ line, vars });
  };
  const lookup = (name) => {
    const f = frames[frames.length - 1];
    if (f && !f.globals.has(name) && name in f.vars) return f.vars[name];
    if (name in globals) return globals[name];
    throw new Error(`undefined variable ${name}`);
  };
  const store = (name, v) => {
    const f = frames[frames.length - 1];
    if (f && !f.globals.has(name)) f.vars[name] = v;
    else globals[name] = v;
  };
  const at = (arr, i) => {
    if (!Array.isArray(arr)) throw new Error('indexing a non-list');
    if (!Number.isInteger(i) || i < 1 || i > arr.length) throw new Error(`index ${i} out of range 1..${arr.length}`);
    return i - 1;
  };
  const BUILTINS = {
    len: (a) => a.length,
    floor: Math.floor,
    min: Math.min,
    max: Math.max,
    copy: (a, i, j) => a.slice(i - 1, j),
    newlist: (n, v) => Array.from({ length: n }, () => v),
    swap: (a, i, j) => {
      const x = at(a, i);
      const y = at(a, j);
      [a[x], a[y]] = [a[y], a[x]];
    },
    append: (a, x) => void a.push(x),
    enqueue: (a, x) => void a.push(x),
    dequeue: (a) => {
      if (!a.length) throw new Error('dequeue from empty queue');
      return a.shift();
    },
  };
  const ev = (n) => {
    switch (n.k) {
      case 'lit': return n.v;
      case 'name': return lookup(n.v);
      case 'list': return n.items.map(ev);
      case 'neg': return -ev(n.a);
      case 'not': return !ev(n.a);
      case 'index': {
        const a = ev(n.a);
        return a[at(a, ev(n.i))];
      }
      case 'call': {
        const args = n.args.map(ev);
        if (BUILTINS[n.f]) return BUILTINS[n.f](...args);
        const p = procs[n.f];
        if (!p) throw new Error(`unknown procedure ${n.f}`);
        return callProc(p, args);
      }
      case 'bin': {
        if (n.op === 'and') return ev(n.a) && ev(n.b);
        if (n.op === 'or') return ev(n.a) || ev(n.b);
        const a = ev(n.a);
        const b = ev(n.b);
        switch (n.op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': return a / b;
          case '==': return a === b;
          case '!=': return a !== b;
          case '<': return a < b;
          case '<=': return a <= b;
          case '>': return a > b;
          case '>=': return a >= b;
        }
      }
    }
    throw new Error(`cannot evaluate ${n.k}`);
  };
  const RET = Symbol('ret');
  const exec = (stmts) => {
    for (const s of stmts) {
      const r = execOne(s);
      if (r && r[RET] !== undefined) return r;
    }
  };
  const execOne = (s) => {
    switch (s.k) {
      case 'proc': return;
      case 'global':
        for (const nm of s.names) frames[frames.length - 1].globals.add(nm);
        return;
      case 'assign': {
        const v = ev(s.e);
        if (s.idx) {
          const a = lookup(s.name);
          a[at(a, ev(s.idx))] = v;
        } else store(s.name, v);
        record(s.line);
        return;
      }
      case 'exec': ev(s.e); record(s.line); return;
      case 'return': {
        const v = s.e ? ev(s.e) : null;
        record(s.line, { return: v });
        return { [RET]: v };
      }
      case 'if':
        for (const br of s.chain) {
          if (br.k === 'else') return exec(br.body);
          const c = ev(br.cond);
          record(br.line);
          if (c) return exec(br.body);
        }
        return;
      case 'while':
        for (;;) {
          const c = ev(s.cond);
          record(s.line);
          if (!c) return;
          const r = exec(s.body);
          if (r) return r;
        }
      case 'for': {
        const to = ev(s.to);
        for (let i = ev(s.from); i <= to; i++) {
          store(s.v, i);
          record(s.line);
          const r = exec(s.body);
          if (r) return r;
        }
        return;
      }
      case 'foreach':
        for (const x of [...ev(s.list)]) {
          store(s.v, x);
          record(s.line);
          const r = exec(s.body);
          if (r) return r;
        }
        return;
    }
  };
  const callProc = (p, args) => {
    if (frames.length > 200) throw new Error('recursion too deep');
    frames.push({ vars: Object.fromEntries(p.params.map((nm, i) => [nm, args[i]])), globals: new Set() });
    const r = exec(p.body);
    frames.pop();
    return r ? r[RET] : null;
  };
  callProc({ params: [], body: [{ k: 'exec', e: parseExpr(entry), line: null }] }, []);
  return steps.filter((s) => s.line !== null);
};
