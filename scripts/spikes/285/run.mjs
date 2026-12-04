// Spike #285: lecture-note quality. Usage: node run.mjs [model] [firstPage] [lastPage]
// v2: slides with the same title are one group (one note block, one call); the slide images go
// in with the text so figures can be redrawn as Mermaid; the output language is fixed per PDF.
// Writes out/<pdf>.<model>.md (notes) and out/<pdf>.<model>.fidelity.json.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const slidesDir = join(here, '..', '..', '..', 'notes', 'lecture_slides');
const PDFS = ['WTH2.pdf', 'con2026_02_Number_Representation.pdf', 'lac_02_slides.pdf'];
const model = process.argv[2] ?? 'haiku';
const first = Number(process.argv[3] ?? 1);
const last = Number(process.argv[4] ?? 20);
const MAX_GROUP = 6;
const cwd = join(tmpdir(), 'spk285');
mkdirSync(cwd, { recursive: true });
mkdirSync(join(here, 'out'), { recursive: true });

const BASE = ['-p', '--model', model, '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--tools', '', '--disable-slash-commands', '--setting-sources', 'project', '--no-session-persistence', '--system-prompt', 'Answer exactly in the requested format.'];

const NOTE_SCHEMA = { type: 'object', properties: { heading: { type: 'string' }, markdown: { type: 'string' }, skip: { type: 'boolean' }, svgs: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, svg: { type: 'string' } }, required: ['name', 'svg'] } } }, required: ['heading', 'markdown', 'skip', 'svgs'] };
const CHECK_SCHEMA = { type: 'object', properties: { unsupported: { type: 'array', items: { type: 'object', properties: { claim: { type: 'string' }, kind: { type: 'string', enum: ['invented', 'wrong', 'distorted', 'omitted-key-point', 'figure-missing-or-wrong'] } }, required: ['claim', 'kind'] } } }, required: ['unsupported'] };
const LANG_SCHEMA = { type: 'object', properties: { language: { type: 'string', description: 'English name of the language the slides are written in' } }, required: ['language'] };

const run = (schema, content) => new Promise((resolve) => {
  const p = spawn('claude', [...BASE, '--json-schema', JSON.stringify(schema)], { cwd, shell: false, windowsHide: true });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('close', () => {
    const line = out.split('\n').find((l) => l.includes('"type":"result"'));
    try { const j = JSON.parse(line); resolve({ data: j.structured_output, cost: j.total_cost_usd ?? 0, err: j.structured_output ? null : (j.result ?? 'no output') }); } catch { resolve({ data: null, cost: 0, err: 'unparsable' }); }
  });
  p.stdin.end(JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n');
});

const text = (t) => ({ type: 'text', text: t });
const image = (file) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: readFileSync(file).toString('base64') } });
const slideText = (pdf, n) => spawnSync('pdftotext', ['-enc', 'UTF-8', '-layout', '-f', String(n), '-l', String(n), join(slidesDir, pdf), '-'], { encoding: 'utf8' }).stdout.trim();

const title = (t) => {
  const line = t.split('\n').map((l) => l.trim()).find((l) => l && !/^[\w.-]+\.(at|com|org)$/i.test(l) && !/^\d+$/.test(l)) ?? '';
  return line.replace(/^\d+\s+/, '').replace(/\s*\((ver[^)]*|cont[^)]*|\d+)\)\s*$/i, '').replace(/\s+\d+$/, '').toLowerCase();
};

const renderPages = (pdf, dir) => {
  mkdirSync(dir, { recursive: true });
  spawnSync('pdftoppm', ['-png', '-r', '70', '-f', String(first), '-l', String(last), join(slidesDir, pdf), join(dir, 'p')]);
  const files = readdirSync(dir).filter((f) => f.endsWith('.png'));
  return (n) => join(dir, files.find((f) => Number(f.match(/-(\d+)\.png$/)[1]) === n));
};

const pool = async (items, size, fn) => { const res = []; let i = 0; await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) { const k = i++; res[k] = await fn(items[k]); } })); return res; };

const slidesBlock = (g) => g.flatMap((s) => [text(`SLIDE ${s.n} text:\n${s.text}\nSLIDE ${s.n} image:`), image(s.img)]);

for (const pdf of PDFS) {
  const imgOf = renderPages(pdf, join(cwd, basename(pdf, '.pdf')));
  const slides = Array.from({ length: last - first + 1 }, (_, i) => first + i).map((n) => ({ n, text: slideText(pdf, n), img: imgOf(n) }));
  let cost = 0;
  const lang = await run(LANG_SCHEMA, [text(`Which language are these lecture slides written in?\n\n${slides.slice(2, 6).map((s) => s.text).join('\n---\n')}`)]);
  cost += lang.cost;
  const language = lang.data?.language ?? 'English';

  const groups = [];
  for (const s of slides) {
    const g = groups.at(-1);
    if (g && title(g[0].text) === title(s.text) && title(s.text) && g.length < MAX_GROUP) g.push(s); else groups.push([s]);
  }

  const rows = await pool(groups, 4, async (g) => {
    const range = g.length > 1 ? `slides ${g[0].n}-${g.at(-1).n}` : `slide ${g[0].n}`;
    const note = await run(NOTE_SCHEMA, [
      text(`Turn ${g.length > 1 ? 'these consecutive lecture slides, which continue one topic,' : 'this lecture slide'} into ONE block of study notes in Markdown. Write in ${language}. Use only what the slides say, invent nothing, no recap or "key points" section, no repeated title heading. Maths in LaTeX with $...$. Photos, clip art and decorative pictures are not figures: mention them in one short line, never draw them. Every figure, diagram, graph, circuit or table on a slide must be redrawn: as a \`\`\`mermaid block when it is a graph, flow, state machine, tree or cycle (keep labels, values and arrows exactly), as a Markdown table when it is a table, otherwise (rings, number lines, circuits, geometry, anything spatial) as a self-contained SVG: put it in svgs with a short kebab-case name (no slide number) and reference it in the markdown as ![caption](NAME.svg); reproduce geometry, labels, values, colours and arrows, text elements for every label. Set skip true only if the slides are just a title, agenda or decoration.`),
      ...slidesBlock(g),
    ]);
    if (!note.data || note.data.skip) return { range, slides: g.map((s) => s.n), note: note.data, cost: note.cost, err: note.err };
    const chk = await run(CHECK_SCHEMA, [
      text(`Compare the NOTE to the slides (text and image). List every statement in the NOTE the slides do not support (invented, wrong, distorted), every key point missing, and every figure that is missing from the NOTE or redrawn wrongly (kind figure-missing-or-wrong). Empty list if faithful.`),
      ...slidesBlock(g),
      text(`NOTE:\n${note.data.markdown}`),
    ]);
    return { range, slides: g.map((s) => s.n), note: note.data, check: chk.data, cost: note.cost + chk.cost, err: note.err ?? chk.err };
  });
  cost += rows.reduce((s, r) => s + (r.cost ?? 0), 0);

  const tag = `${basename(pdf, '.pdf')}.${model}`;
  const svgDir = join(here, 'out', `${tag}.diagrams`);
  let svgCount = 0;
  for (const r of rows) for (const f of r.note?.svgs ?? []) { mkdirSync(svgDir, { recursive: true }); writeFileSync(join(svgDir, `s${r.slides[0]}-${f.name}.svg`), f.svg); r.note.markdown = r.note.markdown.replaceAll(`](${f.name}.svg)`, `](s${r.slides[0]}-${f.name}.svg)`); svgCount++; }
  const md = rows.filter((r) => r.note && !r.note.skip).map((r) => `## ${r.note.heading} <!-- ${r.range} -->\n\n${r.note.markdown}\n`).join('\n');
  writeFileSync(join(here, 'out', `${tag}.md`), md.replace(/\]\(([\w-]+)\.svg\)/g, `](${tag}.diagrams/$1.svg)`));
  writeFileSync(join(here, 'out', `${tag}.fidelity.json`), JSON.stringify({ language, rows }, null, 1));
  console.log(`${pdf} (${language}): ${slides.length} slides, ${groups.length} groups, ${rows.filter((r) => r.note && !r.note.skip).length} noted, ${rows.filter((r) => r.check?.unsupported?.length).length} flagged, ${svgCount} svgs, ${rows.filter((r) => r.err).length} errors, $${cost.toFixed(3)}`);
}
