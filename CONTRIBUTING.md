# Contributing

Thanks for your interest! A few ground rules to keep the two skill bundles in sync.

## Shared CLI

`scripts/audiocess.mjs` is the single source of truth for skill behavior. Both `claude/audiocess/scripts/audiocess.mjs` and `codex/audiocess/scripts/audiocess.mjs` are kept identical to it.

If you're adding a new command:

1. Implement it once in `scripts/audiocess.mjs`.
2. Sync both subdirectory copies (`pnpm sync` or `cp scripts/audiocess.mjs claude/audiocess/scripts/ && cp scripts/audiocess.mjs codex/audiocess/scripts/`).
3. Document it in **both** `claude/audiocess/SKILL.md` and `codex/audiocess/AGENTS.md`.
4. Add an example prompt to `examples/` if relevant.

## Testing locally

```bash
# Anonymous mode
unset AUDIOCESS_API_KEY
node scripts/audiocess.mjs quota
node scripts/audiocess.mjs convert ./fixtures/sample.mp3 wav
node scripts/audiocess.mjs download <downloadToken>

# Authenticated mode
export AUDIOCESS_API_KEY=sk-ac-test_…
node scripts/audiocess.mjs me
```

Point at a staging environment with `AUDIOCESS_BASE_URL=https://staging.audiocess.app`.

## Code style

- Node 18+, no external dependencies (we rely on built-in `fetch` / `FormData` / `Blob`).
- All command output is JSON on stdout. Errors go to stdout too, with `ok: false` — keep that contract.
- Keep the CLI single-file and zero-dep so it stays trivial for an agent to invoke via Bash.

## Reporting bugs

Open an issue with: command you ran, full JSON output, `node --version`, and whether you were authenticated.
