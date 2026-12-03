// Spike #284: headless `claude -p` runner. Usage: node run.mjs [model]   (default haiku)
// Runs 5 slide-sized structured prompts (one German) and 2 image prompts, writes out/<model>.json.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const model = process.argv[2] ?? 'haiku';
const cwd = join(tmpdir(), 'spk284');
mkdirSync(cwd, { recursive: true });
mkdirSync(join(here, 'out'), { recursive: true });

const SYSTEM = 'Answer exactly in the requested format. Do not use tools unless told to.';
const BASE = ['-p', '--model', model, '--output-format', 'json', '--disable-slash-commands', '--setting-sources', 'project', '--no-session-persistence', '--system-prompt', SYSTEM];

const NOTE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    key_terms: { type: 'array', items: { type: 'string' } },
    quiz: {
      type: 'array',
      items: { type: 'object', properties: { q: { type: 'string' }, a: { type: 'string' } }, required: ['q', 'a'] },
    },
  },
  required: ['title', 'summary', 'key_terms', 'quiz'],
};

const SLIDES = [
  ['dijkstra-en', 'Dijkstra\n- Single-source shortest paths, edge weights >= 0\n- Keep dist[v] estimates; priority queue Q ordered by dist\n- Repeat: extract u with minimal dist, relax every edge (u,v): dist[v] = min(dist[v], dist[u]+w(u,v))\n- Runtime O((V+E) log V) with a binary heap\n- Fails with negative edges: a settled vertex may later improve'],
  ['mergesort-en', 'Merge Sort\n- Divide: split array A[1..n] in two halves\n- Conquer: sort both halves recursively\n- Combine: merge two sorted halves in Theta(n)\n- Recurrence T(n) = 2T(n/2) + Theta(n), so T(n) = Theta(n log n)\n- Needs Theta(n) extra memory; stable'],
  ['hashing-de', 'Hashtabellen\n- Schluessel k wird mit h(k) auf einen Index in T[0..m-1] abgebildet\n- Kollisionen: Verkettung (Liste pro Slot) oder offene Adressierung\n- Lastfaktor alpha = n/m; erwartete Suchzeit Theta(1 + alpha) bei einfachem uniformem Hashing\n- Gute Hashfunktion: Divisionsmethode h(k) = k mod m, m Primzahl, nicht nahe einer 2er-Potenz'],
  ['tcp-en', 'TCP congestion control\n- cwnd grows by 1 MSS per ACK in slow start (doubles per RTT) until ssthresh\n- Congestion avoidance: +1 MSS per RTT\n- On triple duplicate ACK: ssthresh = cwnd/2, cwnd = ssthresh (fast recovery)\n- On timeout: ssthresh = cwnd/2, cwnd = 1 MSS, back to slow start'],
  ['bayes-de', 'Satz von Bayes\n- P(A|B) = P(B|A) P(A) / P(B)\n- Totale Wahrscheinlichkeit: P(B) = sum_i P(B|A_i) P(A_i)\n- Beispiel: Test mit Sensitivitaet 0.99, Spezifitaet 0.95, Praevalenz 1%\n- Dann P(krank | positiv) = 0.99*0.01 / (0.99*0.01 + 0.05*0.99) ~ 0.167'],
];

const textPrompt = (slide) => `Turn this lecture slide into study notes. Keep the language of the slide. Use only what the slide says, invent nothing. Give a title, a 2 sentence summary, the key terms and 2 quiz questions with short answers.\n\nSLIDE:\n${slide}`;

const call = (args, input, tag) => {
  const t0 = Date.now();
  const r = spawnSync('claude', args, { input, encoding: 'utf8', cwd, shell: false, maxBuffer: 64 * 1024 * 1024, timeout: 300000 });
  const wall = Date.now() - t0;
  let j = null;
  try { j = JSON.parse(r.stdout); } catch { /* keep null */ }
  return {
    tag, status: r.status, wall_ms: wall, api_ms: j?.duration_api_ms, cost: j?.total_cost_usd, turns: j?.num_turns,
    is_error: j?.is_error, subtype: j?.subtype, denials: j?.permission_denials?.length,
    cache_create: j?.usage?.cache_creation_input_tokens, input_tokens: j?.usage?.input_tokens, output_tokens: j?.usage?.output_tokens,
    structured: j?.structured_output ?? null, result: j?.result, stderr: r.stderr?.slice(0, 400), raw_head: j ? undefined : r.stdout?.slice(0, 400),
  };
};

const results = [];

for (const [name, slide] of SLIDES) {
  const res = call([...BASE, '--tools', '', '--json-schema', JSON.stringify(NOTE_SCHEMA)], textPrompt(slide), `text:${name}`);
  const s = res.structured;
  res.valid = !!s && typeof s.title === 'string' && Array.isArray(s.key_terms) && Array.isArray(s.quiz) && s.quiz.length > 0;
  results.push(res);
  console.log(res.tag, res.status, res.wall_ms + 'ms', '$' + res.cost, 'valid=' + res.valid);
}

// Image route A: stream-json input with a base64 image block (no tools at all).
const imgBlock = (file) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: readFileSync(join(here, 'img', file)).toString('base64') } });
const streamMsg = (file, text) => JSON.stringify({ type: 'user', message: { role: 'user', content: [imgBlock(file), { type: 'text', text }] } }) + '\n';
const MERMAID_SCHEMA = { type: 'object', properties: { mermaid: { type: 'string' }, nodes: { type: 'array', items: { type: 'string' } }, confidence: { type: 'string', enum: ['high', 'medium', 'low'] } }, required: ['mermaid', 'nodes', 'confidence'] };
const TRANSCRIBE_SCHEMA = { type: 'object', properties: { text: { type: 'string' }, language: { type: 'string' } }, required: ['text', 'language'] };

for (const [name, file, text, schema] of [
  ['graph', 'graph.png', 'Convert this slide diagram to a Mermaid graph (edge labels are weights). Transcribe exactly what is drawn.', MERMAID_SCHEMA],
  ['sheet', 'sheet-1.png', 'Transcribe the text of this page. Keep maths as LaTeX in $...$.', TRANSCRIBE_SCHEMA],
]) {
  const t0 = Date.now();
  const r = spawnSync('claude', ['-p', '--model', model, '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', '--disable-slash-commands', '--setting-sources', 'project', '--no-session-persistence', '--system-prompt', SYSTEM, '--tools', '', '--json-schema', JSON.stringify(schema)], { input: streamMsg(file, text), encoding: 'utf8', cwd, maxBuffer: 64 * 1024 * 1024, timeout: 300000 });
  const wall = Date.now() - t0;
  const lines = r.stdout.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const last = lines.findLast((l) => l.type === 'result');
  results.push({ tag: `image-stream:${name}`, status: r.status, wall_ms: wall, api_ms: last?.duration_api_ms, cost: last?.total_cost_usd, is_error: last?.is_error, structured: last?.structured_output ?? null, result: last?.result, stderr: r.stderr?.slice(0, 400) });
  console.log(`image-stream:${name}`, r.status, wall + 'ms', '$' + last?.total_cost_usd);
}

// Image route B: path in the prompt, Read tool only, file dir granted with --add-dir.
for (const [name, file, text] of [
  ['graph', 'graph.png', 'Convert this slide diagram to a Mermaid graph (edge labels are weights).'],
  ['sheet', 'sheet-1.png', 'Transcribe the text of this page. Keep maths as LaTeX in $...$.'],
]) {
  const path = join(here, 'img', file);
  const res = call([...BASE, '--tools', 'Read', '--allowedTools', 'Read', '--add-dir', join(here, 'img'), '--json-schema', JSON.stringify(name === 'graph' ? MERMAID_SCHEMA : TRANSCRIBE_SCHEMA)], `${text}\nImage file: ${path}`, `image-read:${name}`);
  results.push(res);
  console.log(res.tag, res.status, res.wall_ms + 'ms', '$' + res.cost, 'turns=' + res.turns);
}

writeFileSync(join(here, 'out', `${model}.json`), JSON.stringify(results, null, 2));
