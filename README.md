# AudioCess Skills

> Installable skill bundles that let **Claude** and **OpenAI Codex** drive [AudioCess](https://audiocess.app) — a hosted audio processing API — end-to-end.

Convert formats, trim, normalize, fade, change volume, reverse, read metadata, and (with an API key) transcribe / analyze / AI-tag audio — all through your AI agent of choice.

```text
audiocess-skills/
├── claude/audiocess/      # Anthropic Skills format (SKILL.md + scripts)
├── codex/audiocess/       # OpenAI Codex CLI skill (AGENTS.md + scripts)
├── scripts/audiocess.mjs  # Shared Node CLI used by both skills
├── examples/              # Example prompts you can paste into either agent
└── README.md
```

Both skill bundles share the same Node CLI (`scripts/audiocess.mjs`), so behavior stays identical across agents.

---

## Two modes, one skill

| Mode | How it activates | Limits | AI commands |
|---|---|---|---|
| **Anonymous trial** | Run the skill with no key set | 3 files/day per IP, 50 MB max per file, CPU-only operations | ❌ |
| **Authenticated** | `export AUDIOCESS_API_KEY=sk-ac-…` | Full plan tier (Pro: 100 files/mo @ 500MB; Creator: unlimited @ 2GB) | ✅ |

The trial is deliberately small — enough to run a real round-trip (upload → convert/trim/normalize → download) without an account. For anything serious, [grab an API key](https://audiocess.app/dashboard?tab=api).

---

## Install

### Claude (Claude Code, Claude Desktop, Claude API)

1. Copy the `claude/audiocess/` directory into your skills folder:
   ```bash
   # Claude Code (project-scoped)
   mkdir -p .claude/skills
   cp -r claude/audiocess .claude/skills/

   # …or user-scoped
   mkdir -p ~/.claude/skills
   cp -r claude/audiocess ~/.claude/skills/
   ```
2. (Optional) Export your key for full access:
   ```bash
   export AUDIOCESS_API_KEY=sk-ac-live_your_key_here
   ```
3. Start Claude and ask it to do something with audio — e.g. *"Convert ~/Music/demo.mp3 to FLAC."*

### OpenAI Codex CLI

1. Drop `codex/audiocess/` into your project root, or into `~/.codex/skills/`.
2. Reference the skill from your `~/.codex/config.toml`:
   ```toml
   [[skills]]
   name = "audiocess"
   path = "~/.codex/skills/audiocess"
   ```
3. Export your key (optional):
   ```bash
   export AUDIOCESS_API_KEY=sk-ac-live_your_key_here
   ```

### Just the CLI

The CLI works standalone — useful for shell scripts, CI, or any agent that can shell out:

```bash
node audiocess-skills/scripts/audiocess.mjs help
```

Requires Node 18+ (uses built-in `fetch` and `FormData`).

---

## Command reference

| Command | Args | Auth required | Description |
|---|---|---|---|
| `me` | — | No (returns guest status if unauth) | Account + quota |
| `quota` | — | No | Guest daily quota |
| `upload` | `<file>` | No | Upload a file |
| `metadata` | `<file\|jobId>` | No | Read ID3 / Vorbis / iTunes tags |
| `convert` | `<input> <format> [sampleRate]` | No | `mp3 \| wav \| flac \| ogg \| aac` |
| `trim` | `<input> <startSec> <endSec>` | No | |
| `normalize` | `<input>` | No | EBU R128 loudness normalize |
| `fade-in` | `<input> <durationSec>` | No | |
| `fade-out` | `<input> <durationSec>` | No | |
| `volume` | `<input> <gainDb>` | No | |
| `reverse` | `<input>` | No | |
| `status` | `<jobId>` | Yes | Poll until completed |
| `download` | `<jobIdOrToken> [outputPath]` | No | Save the processed file |
| `transcribe` | `<jobId>` | **Yes** | AI — speech-to-text |
| `analyze` | `<jobId>` | **Yes** | AI — quality + technical analysis |
| `tag` | `<jobId>` | **Yes** | AI — suggest ID3 metadata |

All commands print **JSON to stdout**, both for success and for errors. Errors include `error`, `status`, `upgradeUrl` (when relevant), and `hint`.

---

## Upgrade path

The free trial maps cleanly onto AudioCess's existing IP-based guest limiter (see `artifacts/api-server/src/lib/ipLimiter.ts` in the platform repo). To remove the cap and unlock AI features:

1. Sign up at <https://audiocess.app>.
2. Generate an API key in the dashboard under **API Keys** (Free plan includes one key with 20 files/mo).
3. `export AUDIOCESS_API_KEY=sk-ac-…` — the skill picks it up automatically on the next run.

**Pro** ($7/mo) adds 100 files/mo, 500MB per file, AI transcription / analysis / tagging.
**Creator** ($15/mo) bumps to unlimited files, 2GB per file, and higher AI quotas.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Unknown command: …` | Run `node scripts/audiocess.mjs help` for the list. |
| `Daily guest limit reached` (429) | You've used your 3 anonymous files for the day. Set `AUDIOCESS_API_KEY`. |
| `File too large for guest mode` | 50 MB cap on the free trial. Compress first or upgrade. |
| `'transcribe' is an AI feature…` | AI commands need a key — Pro plan and above. |
| `Job failed: …` (auth mode) | Re-upload — the source file may be corrupt or in a format ffmpeg can't read. |
| `VPN or proxy connections are not allowed` | The anonymous trial blocks VPN/proxy IPs. Sign up to bypass. |

---

## Contributing

PRs welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md). The two skill bundles intentionally share a single CLI so behavior stays in sync; please mirror any new command into both `SKILL.md` and `AGENTS.md`.

## License

MIT — see [LICENSE](./LICENSE).
