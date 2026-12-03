// Usage: node run.mjs            (a only + cached b/c results)
//        node run.mjs --ai       (also calls `claude -p` for missing b/c outputs, 1 call each)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALGOS, normalise } from './algos.mjs';
import { REF } from './ref.mjs';
import { parse, run } from './steplang.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'out');
mkdirSync(out, { recursive: true });
const cwd = join(tmpdir(), 'spk287');
mkdirSync(cwd, { recursive: true });
const AI = process.argv.includes('--ai');

const SPEC = `StepLang (a restricted language run by our own interpreter):
- Blocks by indentation (2 spaces). Every statement line ends with "  # N" where N is the pseudocode line number it implements (the number shown left of the pseudocode).
- Statements: "proc Name(a, b):" ; "global x, y" (makes x, y refer to shared globals instead of locals) ; "x = expr" ; "A[i] = expr" ; "if cond:" / "elif cond:" / "else:" ; "while cond:" ; "for i = a to b:" (inclusive) ; "for v in list:" ; "return expr" ; call statements like "swap(A, i, j)", "append(L, x)", "Visit(v)".
- Expressions: numbers, "strings", true, false, inf, [a, b] lists, names, A[i] (indices are 1-based, out of range is an error), + - * / == != < <= > >=, and, or, not (and/or short-circuit), parentheses, calls.
- Builtins: len(L), floor(x), min(a,b), max(a,b), copy(A, i, j) (new list of A[i..j], 1-based inclusive), newlist(n, value), swap(A, i, j), append(L, x), enqueue(Q, x), dequeue(Q).
- Variables set in a proc are local to it. Parameters that are lists are passed by reference. There are no other statements, no classes, no imports.
- Mark every pseudocode line that does work (assignments, loops, ifs, calls, returns) with its number. Lines like "else:" and "Algorithm ..." headers carry no mark.`;

const DATA = `Predefined globals (not assigned by your program): n (vertex count or array length), A (the input array, 1-based), x, s (start vertex), Adj (Adj[u] is the list of neighbours of vertex u; for Dijkstra it is a list of [v, weight] pairs), G and w (placeholders, unused: ignore them). Vertices are 1..n.`;

const withNumbers = (a) => a.pseudo.map((l, i) => `${String(i + 1).padStart(2)}  ${l}`).join('\n');

const promptB = (a) => `Translate this lecture pseudocode into StepLang. Reply with ONLY the program in one \`\`\`steplang code block, no explanation.

${SPEC}

${DATA}
The program will be started by calling: ${a.entry}

Pseudocode:
${withNumbers(a)}`;

const promptC = (a) => `Execute this lecture pseudocode by hand and write down the step trace. Reply with ONLY a JSON array in one \`\`\`json code block, no explanation.

Each element is {"line": N, "vars": {...}} where N is the pseudocode line number (shown left of the pseudocode) whose work was just completed, and vars is the full state of the algorithm's variables AFTER that line (arrays as JSON lists in index order 1..n, unset variables omitted, infinity as the string "inf"). Record a step for every executed line that does work: assignments, each evaluation of an if / else if / while condition, each iteration of a for loop (once the loop variable is set), calls (after the callee has finished) and returns (add "return": value to vars). "Algorithm ..." headers, blank lines and a plain "else" get no step. Include the shared input arrays that the algorithm modifies (A, dist, visited, order, ...) in every step; for recursive algorithms include the current call's locals.

${DATA}
Concrete input: ${JSON.stringify(a.globals())}
The algorithm is started by calling: ${a.entry}

Pseudocode:
${withNumbers(a)}`;

const ask = (prompt) => {
  const r = spawnSync(
    'claude',
    ['-p', '--model', 'sonnet', '--tools', '', '--disable-slash-commands', '--setting-sources', 'project', '--system-prompt', 'Answer exactly in the requested format. Do not use tools.'],
    { input: prompt, encoding: 'utf8', cwd, shell: true, maxBuffer: 64 * 1024 * 1024, timeout: 590000 },
  );
  if (r.status !== 0) throw new Error(`claude failed: ${r.stderr || r.error}`);
  return r.stdout;
};
const cached = (file, make) => {
  const p = join(out, file);
  if (existsSync(p)) return readFileSync(p, 'utf8');
  if (!AI) return null;
  const text = make();
  writeFileSync(p, text);
  return text;
};
const block = (text, lang) => {
  const m = text.match(new RegExp('```' + lang + '\\s*\\n([\\s\\S]*?)```'));
  return m ? m[1] : text;
};

const lines = (t) => t.map((s) => s.line).join(',');
const verdict = (a, trace) => {
  const problems = [];
  if (!trace.length) return ['empty trace'];
  const bad = trace.find((s) => !(s.line >= 1 && s.line <= a.pseudo.length && a.pseudo[s.line - 1].trim()));
  if (bad) problems.push(`invalid line ${bad.line}`);
  const last = normalise(trace[trace.length - 1].vars);
  if (!a.check(last, a.globals())) problems.push('wrong final state');
  return problems;
};
const lineDiff = (ref, got) => {
  const r = ref.map((s) => s.line);
  const g = got.map((s) => s.line);
  if (r.join() === g.join()) return 'same';
  let i = 0;
  while (i < r.length && i < g.length && r[i] === g[i]) i++;
  return `differs at step ${i + 1} (ref ${r.length} steps, got ${g.length})`;
};

const rows = [];
for (const a of ALGOS) {
  const ref = REF[a.name](a.globals());
  const row = { name: a.name, a: verdict(a, ref).join('; ') || 'ok', aSteps: ref.length };

  try {
    const src = cached(`b-${a.name}.txt`, () => ask(promptB(a)));
    if (src === null) row.b = 'not run';
    else {
      const code = block(src, 'steplang');
      const missing = code.split('\n').filter((l) => l.trim() && !/#\s*\d+\s*$/.test(l) && !/^\s*(else:|proc\b|global\b)/.test(l));
      const trace = run(parse(code), a.globals(), a.entry);
      const v = verdict(a, trace);
      row.b = `${v.join('; ') || 'ok'}; lines ${lineDiff(ref, trace)}${missing.length ? `; ${missing.length} unmarked lines` : ''}`;
    }
  } catch (e) {
    row.b = `ERROR ${e.message.split('\n')[0]}`;
  }

  try {
    const raw = cached(`c-${a.name}.txt`, () => ask(promptC(a)));
    if (raw === null) row.c = 'not run';
    else {
      const trace = JSON.parse(block(raw, 'json'));
      const v = verdict(a, trace);
      row.c = `${v.join('; ') || 'ok'}; lines ${lineDiff(ref, trace)}`;
    }
  } catch (e) {
    row.c = `ERROR ${e.message.split('\n')[0]}`;
  }
  rows.push(row);
}
for (const r of rows) console.log(`${r.name}\n  a: ${r.a} (${r.aSteps} steps)\n  b: ${r.b}\n  c: ${r.c}`);
