# Spike #289: null-core and local GGUF as an alternate provider

**Verdict: no-go on null-core as the provider today, go on a plain llama-server provider later (text only).**

## null-core state (TorresVisual/null-core, main, 2026-12-04)

- The daemon binary has one subcommand: `null-core engine install|list|use|rollback|manifest` (llama.cpp build manager).
- `null-core-protocol` is a stub (`//! See issue #1`); the CLI client (`run`, `chat`, `models`, #41) and daemon lifecycle (#44) are open.
- Nothing there exposes a generate-with-schema call. It is built for coding agents, not one-shot structured extraction.
- Open `llama-server` crash on the default MoE profile (null-core#79, CUDA illegal memory access); the 35B-A3B run here needed `--n-cpu-moe 30` and did not crash.

So a `Provider` impl cannot target null-core yet. It can target what null-core wraps: `llama-server`'s OpenAI-compatible `/v1/chat/completions` with `response_format: json_schema`. A later null-core would only be the thing that starts and supervises that server.

## Run

`node run.mjs <file in C:/Models> [extra llama-server args]`. One medium-granularity call per section, same prompt and schema as #288, schema-constrained by llama-server. Sections: Number Representation slides 6-34 (English), WTH2 slides 1-25 (German). RTX 4070 Ti SUPER 16 GB, llama.cpp b12211, `-c 16384`. Haiku reference: `scripts/spikes/288/out/*.md` (medium), 3.8-6.5 s, about $0.001 per call.

| Model | Load | English 6-34 | German 1-25 | Result |
|---|---|---|---|---|
| Qwen3-4B-Instruct-2507 Q4_K_M (2.5 GB) | 3 s | 8.5 s, 14 concepts | 12.0 s, 12 concepts | valid; 2 dangling `requires` in German |
| gpt-oss-20b MXFP4 (12 GB) | 9 s | 5.4 s, 12 concepts | 89.8 s, **failed** | German: whitespace loop inside a string until `max_tokens`, unparsable |
| Qwen3.6-35B-A3B Q4_K_M (22 GB, `--n-cpu-moe 30`) | 10 s | 41 s, 11 concepts | 38 s, **7** concepts | valid, fewer concepts, skips the urn-model definitions |
| Qwen3.8-27B IQ3_S (12 GB) | 8 s | 34.5 s, 11 concepts | 42 s, 11 concepts | valid, closest to Haiku |

All slide numbers in range, no dangling `requires` except the rows noted. Ratings are by reading the lists against Haiku's (`out/*.md`), one reader, two sections: indicative, not a benchmark.

## Quality against Haiku

- Concept coverage of the core definitions matches: positional systems, binary, hex, two's complement, negation, subtraction, overflow, underflow; Laplace, urn models, hypergeometric, multinomial, binomial, discrete spaces. Haiku also lists rational binary numbers and schoolbook addition; the 4B model pads instead (unsigned addition and binary-to-hex conversion as separate concepts).
- German stays German on every model. Definitions stay close to the slides.
- Glyph slips: the text layer's Ω arrives as a different symbol and the models propagate it (`|Φ|` in 4B, `\mathcal{F}` in 27B). Haiku reproduced Ω correctly.
- Qwen3-4B is the practical pick: 2.5 GB, 8-12 s, fits next to the app. The 27B is the quality pick at about 40 s per section; the 35B-A3B is not worth its 22 GB here.

## Consequences

- **Text only.** No vision-capable GGUF with an mmproj is in `C:\Models`, so the image prompts #284 covered (diagram to Mermaid, scanned sheet) were not tested and stay on the Claude CLI.
- **Provider shape holds.** `generate(prompt, schema, images)` maps to the OpenAI call; `images` is rejected by this provider. Error variants from #284 gain `server unreachable`; "not logged in" does not apply.
- **Must have a token cap and a repetition guard.** gpt-oss looped inside a string; schema-constrained decoding does not stop that. Set `max_tokens`, treat truncation as failure, and validate (slide range, `requires` names) as #284 already requires.
- **Thinking off.** Reasoning models need it disabled (`chat_template_kwargs.enable_thinking=false`, `reasoning_effort=low`); this run sent both and every Qwen model answered without reasoning text.
- Per-call cost is zero but latency is 2-10x Haiku, and a 40-slide lecture is 1-2 minutes on the 4B, several on the 27B, serial (one GPU). The model must fit beside whatever else holds VRAM.
- **Decision for #283:** keep the Claude CLI as the first provider. A local provider is a later, opt-in item: user-configured llama-server URL, 4B default, no null-core dependency; revisit null-core once #41 gives it a stable generate call.
