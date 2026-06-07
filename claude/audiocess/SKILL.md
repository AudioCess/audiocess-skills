---
name: audiocess
description: Process audio files end-to-end through AudioCess — convert formats (MP3/WAV/FLAC/OGG/AAC), trim, normalize, fade, change volume, reverse, read metadata, and (with an API key) transcribe, analyze, and AI-tag. Works anonymously for a small free trial (3 files/day, 50MB max, non-AI operations only) or authenticated for full Pro/Creator access. Use whenever the user asks to convert, edit, clean up, analyze, or transcribe an audio file.
---

# AudioCess Skill (Claude)

This skill lets Claude drive [AudioCess](https://audiocess.app) — a hosted audio processing API — on the user's behalf. It auto-detects an API key from the environment and falls back to a free anonymous trial when none is present.

## Modes

| Mode          | Activated by                          | Limits                                              | AI commands |
|---------------|---------------------------------------|-----------------------------------------------------|-------------|
| Authenticated | `AUDIOCESS_API_KEY` env var (`sk-ac-…`) | Full plan tier (Pro: 100 files / 500MB; Creator: unlimited / 2GB) | ✅ enabled  |
| Anonymous     | Nothing set                           | 3 files/day per IP, 50MB max, CPU-only operations   | ❌ gated    |

If the user invokes an AI command (`transcribe`, `analyze`, `tag`) without a key, **return the upsell message verbatim** rather than retrying — tell them to grab a key from <https://audiocess.app/dashboard?tab=api>.

## How to use

Run the bundled CLI with Bash. It prints JSON to stdout on success, JSON `{ ok: false, error, hint, upgradeUrl }` on failure.

```bash
node "${SKILL_DIR}/scripts/audiocess.mjs" <command> [...args]
```

Where `${SKILL_DIR}` is this skill's directory. Most agents resolve it as `~/.claude/skills/audiocess` or wherever the skill was installed.

### Command reference

| Command | Args | Notes |
|---|---|---|
| `me` | — | Account + quota (anonymous → guest status) |
| `quota` | — | Guest quota only (no key needed) |
| `upload` | `<file>` | Returns `jobId` (auth) or `sessionToken` (anon) |
| `metadata` | `<file\|jobId>` | Reads ID3 / Vorbis / iTunes tags |
| `convert` | `<input> <format> [sampleRate]` | `mp3 \| wav \| flac \| ogg \| aac` |
| `trim` | `<input> <startSec> <endSec>` | |
| `normalize` | `<input>` | EBU R128 loudness normalize |
| `fade-in` | `<input> <durationSec>` | |
| `fade-out` | `<input> <durationSec>` | Auto-fetches total duration |
| `volume` | `<input> <gainDb>` | |
| `reverse` | `<input>` | |
| `status` | `<jobId>` | Poll until completed (auth only) |
| `download` | `<jobIdOrToken> [outputPath]` | Saves to cwd by default |
| `transcribe` | `<jobId>` | **AI — API key required** |
| `analyze` | `<jobId>` | **AI — API key required** |
| `tag` | `<jobId>` | **AI — API key required** |

`<input>` is one of: a local file path, a `jobId` (auth mode), or a `sessionToken` (anon mode). The CLI figures it out automatically.

## Workflows

### Convert a local file to FLAC (works in either mode)

```bash
node scripts/audiocess.mjs convert ./podcast.mp3 flac 48000
node scripts/audiocess.mjs download <token-or-jobId-from-previous-output> ./podcast.flac
```

In **anonymous** mode the first command returns `{ downloadToken, downloadUrl }`. In **authenticated** mode it returns a `jobId` with a `downloadUrl` once the job is `completed`.

### Trim → normalize → fade-out (chained, authenticated)

```bash
JOB=$(node scripts/audiocess.mjs upload ./song.wav | jq -r .jobId)
node scripts/audiocess.mjs trim      $JOB 0  120
node scripts/audiocess.mjs normalize $JOB
node scripts/audiocess.mjs fade-out  $JOB 4
node scripts/audiocess.mjs download  $JOB ./song-edited.wav
```

### Transcribe (auth only)

```bash
JOB=$(node scripts/audiocess.mjs upload ./voice-memo.m4a | jq -r .jobId)
node scripts/audiocess.mjs transcribe $JOB
```

If `AUDIOCESS_API_KEY` is missing the CLI exits with:

```json
{
  "ok": false,
  "error": "'transcribe' is an AI feature that requires an AudioCess API key. …",
  "upgradeUrl": "https://audiocess.app/dashboard?tab=api",
  "aiFeatureGated": true
}
```

When you see `aiFeatureGated: true`, do **not** retry. Tell the user the feature needs a key and link them to the upgrade URL.

## Error handling guidance

| Status | Likely cause | What to tell the user |
|---|---|---|
| `401` | Missing/invalid API key | Generate a fresh key in the dashboard. |
| `403` | Plan-gated feature, or monthly quota exhausted | Show `quotaResetsOn` and link to upgrade. |
| `413` | File too large | Anon: 50MB; Pro: 500MB; Creator: 2GB. |
| `429` | Anon: daily limit reached; auth: rate limit | Anon → suggest signing up. Auth → wait and retry. |
| `422` | File format not supported (e.g. transcribe) | Convert to MP3/WAV first. |

The CLI's JSON error payload always includes `hint` (anon mode only) and `upgradeUrl` when relevant — surface those verbatim.

## Example prompts

- "Convert `~/recordings/interview.m4a` to MP3 at 192 kbps and save next to the original."
- "Trim the first 30 seconds off `song.wav`, normalize it, and fade out the last 5 seconds."
- "What ID3 tags does `track.flac` already have?"
- "Transcribe `voicemail.mp3` and write the transcript to `voicemail.txt`."  *(needs `AUDIOCESS_API_KEY`)*

## Configuration

| Env var | Default | Purpose |
|---|---|---|
| `AUDIOCESS_API_KEY` | — | Bearer token from the dashboard. Enables full plan tier. |
| `AUDIOCESS_BASE_URL` | `https://audiocess.app` | Override for self-hosted or test environments. |

Repo & full docs: <https://github.com/audiocess/audiocess-skills>
