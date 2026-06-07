# AudioCess Skill (OpenAI Codex / Codex CLI)

A drop-in skill for [OpenAI Codex CLI](https://github.com/openai/codex) that lets the agent process audio through [AudioCess](https://audiocess.app): convert, trim, normalize, fade, volume, reverse, read metadata, and — with an API key — transcribe, analyze, and AI-tag.

## When to use

Trigger this skill whenever the user asks the agent to:

- Convert audio between MP3, WAV, FLAC, OGG, AAC, etc.
- Trim, fade, normalize loudness, change volume, or reverse audio
- Read metadata tags from an audio file
- Transcribe speech, analyze audio quality, or suggest ID3 tags *(API key required)*

## Modes

The skill auto-detects `AUDIOCESS_API_KEY` from the environment:

- **With key (`sk-ac-…`)** — full Pro/Creator plan access, AI commands enabled.
- **Without key** — anonymous guest mode: 3 files/day per IP, 50MB max per file, CPU-only operations (no AI).

When the user asks for an AI command without a key, the CLI returns a structured error with `aiFeatureGated: true`. Surface the upsell URL — don't retry.

## Invocation

The skill ships a single Node ≥18 script — no install step beyond `node`:

```bash
node ./scripts/audiocess.mjs <command> [...args]
```

It writes JSON to stdout. Pipe through `jq` to grab specific fields when chaining commands.

## Commands

```
me                                      Show account + quota
quota                                   Show guest quota (no key required)
upload <file>                           Upload a file (returns jobId or sessionToken)
metadata <file|jobId>                   Read metadata tags
convert <input> <format> [sampleRate]   Convert to mp3|wav|flac|ogg|aac
trim <input> <startSec> <endSec>
normalize <input>
fade-in <input> <durationSec>
fade-out <input> <durationSec>          Auto-fetches duration
volume <input> <gainDb>
reverse <input>
status <jobId>                          Poll until completed (auth only)
download <jobIdOrToken> [outputPath]
transcribe <jobId>                      AI — requires AUDIOCESS_API_KEY
analyze <jobId>                         AI — requires AUDIOCESS_API_KEY
tag <jobId>                             AI — requires AUDIOCESS_API_KEY
```

`<input>` accepts a local file path, a `jobId` (authenticated mode), or a `sessionToken` (anonymous mode) — the CLI figures it out.

## Examples

### Free trial — convert a file to FLAC

```bash
# No API key needed. Uses anonymous guest quota (3 files / day / IP).
node scripts/audiocess.mjs convert ./demo.mp3 flac
# → { ok: true, mode: "anonymous", downloadToken: "…", downloadUrl: "…", remaining: 2 }

node scripts/audiocess.mjs download <downloadToken> ./demo.flac
```

### Full pipeline (authenticated)

```bash
export AUDIOCESS_API_KEY=sk-ac-live_…

JOB=$(node scripts/audiocess.mjs upload ./song.wav | jq -r .jobId)
node scripts/audiocess.mjs trim      $JOB 0 120
node scripts/audiocess.mjs normalize $JOB
node scripts/audiocess.mjs fade-out  $JOB 4
node scripts/audiocess.mjs download  $JOB ./song-edited.wav
```

### Transcribe a voice memo

```bash
# Requires AUDIOCESS_API_KEY. Without it, the command exits with aiFeatureGated: true.
JOB=$(node scripts/audiocess.mjs upload ./memo.m4a | jq -r .jobId)
node scripts/audiocess.mjs transcribe $JOB | jq -r .transcript > memo.txt
```

## Error contract

Every error is JSON on stdout (and a non-zero exit code), shaped like:

```json
{
  "ok": false,
  "error": "Daily guest limit reached. Sign in for more.",
  "status": 429,
  "upgradeUrl": "https://audiocess.app/dashboard?tab=api",
  "hint": "Set AUDIOCESS_API_KEY (sk-ac-...) for full Pro/Creator access."
}
```

The agent should:

1. **Show `error` verbatim** to the user — it's already in plain English.
2. **Pass `upgradeUrl` through** when present.
3. **Not retry** when `aiFeatureGated: true` is set — the failure is intentional.

## Configuration

| Env var | Default | Purpose |
|---|---|---|
| `AUDIOCESS_API_KEY` | — | Bearer token (`sk-ac-…`) from the AudioCess dashboard. Enables full plan tier. |
| `AUDIOCESS_BASE_URL` | `https://audiocess.app` | Override base URL for self-hosted / staging. |

## Install

Drop the `codex/audiocess/` directory into your project (or `~/.codex/skills/`) and reference it from your Codex config. See the top-level [README](../../README.md) for the full install instructions.

Repo: <https://github.com/audiocess/audiocess-skills>
