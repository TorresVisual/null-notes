// Spike #285: lecture-note quality. Usage: node run.mjs [model] [firstPage] [lastPage]
// Per slide: generate a note section, then a fidelity check (claims not supported by the slide text).
// Writes out/<pdf>.<model>.md (notes) and out/<pdf>.<model>.fidelity.json.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const slidesDir = join(here, '..', '..', '..', 'notes', 'lecture_slides');
const PDFS = ['WTH2.pdf', 'con2026_02_Number_Representation.pdf', 'lac_02_slides.pdf'];
const model = process.argv[2] ?? 'haiku';
const first = Number(process.argv[3] ?? 1);
const last = Number(process.argv[4] ?? 20);
const cwd = join(tmpdir(), 'spk285');
mkdirSync(cwd, { recursive: true });
mkdirSync(join(here, 'out'), { recursive: true });

const BASE = ['-p', '--model', model, '--output-format', 'json', '--tools', '', '--disable-slash-commands', '--setting-sources', 'project', '--no-session-persistence', '--system-prompt', 'Answer exactly in the requested format.'];

const NOTE_SCHEMA = { type: 'object', properties: { heading: { type: 'string' }, markdown: { type: 'string' }, skip: { type: 'boolean' } }, required: ['heading', 'markdown', 'skip'] };
const CHECK_SCHEMA = { type: 'object', properties: { unsupported: { type: 'array', items: { type: 'object', properties: { claim: { type: 'string' }, kind: { type: 'string', enum: ['invented', 'wrong', 'distorted', 'omitted-key-point'] } }, required: ['claim', 'kind'] } } }, required: ['unsupported'] };

const run = (schema, prompt) => new Promise((resolve) => {
  const p = spawn('claude', [...BASE, '--json-schema', JSON.stringify(schema)], { cwd, shell: false, windowsHide: true });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('close', () => { try { const j = JSON.parse(out); resolve({ data: j.structured_output, cost: j.total_cost_usd ?? 0, err: j.structured_output ? null : (j.result ?? 'no output') }); } catch { resolve({ data: null, cost: 0, err: 'unparsable' }); } });
  p.stdin.end(prompt);
});

const slideText = (pdf, n) => spawnSync('pdftotext', ['-enc', 'UTF-8', '-layout', '-f', String(n), '-l', String(n), join(slidesDir, pdf), '-'], { encoding: 'utf8' }).stdout.trim();

const pool = async (items, size, fn) => { const res = []; let i = 0; await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) { const k = i++; res[k] = await fn(items[k]); } })); return res; };

for (const pdf of PDFS) {
  const pages = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const rows = await pool(pages, 4, async (n) => {
    const text = slideText(pdf, n);
    if (text.length < 15) return { n, text, empty: true };
    const note = await run(NOTE_SCHEMA, `Turn this lecture slide into study notes in Markdown. Keep the language of the slide. Use only what the slide says, invent nothing. If the slide is only a title, agenda or decoration, set skip true. LaTeX for maths with $...$.\n\nSLIDE ${n}:\n${text}`);
    if (!note.data || note.data.skip) return { n, text, note: note.data, cost: note.cost, err: note.err };
    const chk = await run(CHECK_SCHEMA, `Compare the NOTE to the SLIDE text. List every statement in the NOTE that the SLIDE does not support (invented, wrong or distorted), and key points of the SLIDE missing from the NOTE. Empty list if faithful.\n\nSLIDE:\n${text}\n\nNOTE:\n${note.data.markdown}`);
    return { n, text, note: note.data, check: chk.data, cost: note.cost + chk.cost, err: note.err ?? chk.err };
  });
  const tag = `${basename(pdf, '.pdf')}.${model}`;
  const md = rows.filter((r) => r.note && !r.note.skip).map((r) => `## ${r.note.heading} <!-- slide ${r.n} -->\n\n${r.note.markdown}\n`).join('\n');
  writeFileSync(join(here, 'out', `${tag}.md`), md);
  writeFileSync(join(here, 'out', `${tag}.fidelity.json`), JSON.stringify(rows, null, 1));
  const gen = rows.filter((r) => r.note && !r.note.skip).length;
  const flagged = rows.filter((r) => r.check?.unsupported?.length).length;
  const errs = rows.filter((r) => r.err).length;
  console.log(`${pdf}: ${rows.length} slides, ${gen} noted, ${rows.filter((r) => r.note?.skip).length} skipped, ${rows.filter((r) => r.empty).length} no text, ${flagged} flagged, ${errs} errors, $${rows.reduce((s, r) => s + (r.cost ?? 0), 0).toFixed(3)}`);
}
