#!/usr/bin/env node
// AudioCess skill CLI — shared between Claude and Codex skill bundles.
// Auto-detects AUDIOCESS_API_KEY; falls back to anonymous guest mode (3 files/day, 50MB).
//
// Usage:
//   audiocess <command> [...args]
//
// Commands:
//   upload <file>                                    Upload an audio file.
//   convert <file|jobId|sessionToken> <format> [sampleRate]
//   trim <file|sessionToken> <startSec> <endSec>
//   normalize <file|sessionToken>
//   fade-in <file|sessionToken> <durationSec>
//   fade-out <file|sessionToken> <durationSec>
//   volume <file|sessionToken> <gainDb>
//   reverse <file|sessionToken>
//   metadata <file|jobId>                            Read metadata tags.
//   status <jobId>                                   Poll a job until completed.
//   download <jobId|downloadToken> [outputPath]
//   transcribe <jobId>                               (Pro/Creator — API key required)
//   analyze <jobId>                                  (Pro/Creator — API key required)
//   tag <jobId>                                      (Pro/Creator — API key required)
//   me                                               Show account + quota.
//   quota                                            Show guest quota (anonymous).
//
// Environment:
//   AUDIOCESS_API_KEY      sk-ac-... — enables authenticated mode (full plan tier).
//   AUDIOCESS_BASE_URL     Override base URL (default https://audiocess.app).
//
// Output is JSON on stdout for every command, so the calling agent can parse it.

import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.AUDIOCESS_BASE_URL || "https://audiocess.app").replace(/\/$/, "");
const KEY = process.env.AUDIOCESS_API_KEY?.trim();
const AUTH = KEY ? { Authorization: `Bearer ${KEY}` } : {};
const AI_COMMANDS = new Set(["transcribe", "analyze", "tag"]);

function die(message, extra = {}) {
  // Errors go to stdout as JSON so calling agents can parse them uniformly.
  console.log(JSON.stringify({ ok: false, error: message, ...extra }, null, 2));
  process.exit(1);
}

function out(obj) {
  console.log(JSON.stringify({ ok: true, mode: KEY ? "authenticated" : "anonymous", ...obj }, null, 2));
}

async function api(pathname, init = {}) {
  const url = pathname.startsWith("http") ? pathname : `${BASE}${pathname}`;
  const res = await fetch(url, {
    ...init,
    headers: { Accept: "application/json", ...AUTH, ...(init.headers || {}) },
  });
  const text = await res.text();
  let body;
  try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
  if (!res.ok) {
    const err = body?.error || `HTTP ${res.status}`;
    const upgradeUrl = body?.upgradeUrl || (res.status === 403 || res.status === 429
      ? "https://audiocess.app/dashboard?tab=api" : undefined);
    die(err, {
      status: res.status,
      upgradeUrl,
      hint: !KEY && (res.status === 401 || res.status === 403 || res.status === 429)
        ? "Set AUDIOCESS_API_KEY (sk-ac-...) for full Pro/Creator access. Free guest mode is limited to 3 files/day at 50MB."
        : undefined,
      body,
    });
  }
  const remaining = res.headers.get("x-audiocess-guest-remaining");
  if (remaining !== null && !KEY) body.__guestRemaining = Number(remaining);
  return body;
}

async function uploadMultipart(pathname, fields) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v == null) continue;
    if (v instanceof Blob) form.append(k, v, fields[`${k}__filename`] || "file");
    else if (k.endsWith("__filename")) continue;
    else form.append(k, String(v));
  }
  return api(pathname, { method: "POST", body: form });
}

function readFileAsBlob(filePath) {
  if (!fs.existsSync(filePath)) die(`File not found: ${filePath}`);
  const stat = fs.statSync(filePath);
  if (!KEY && stat.size > 50 * 1024 * 1024) {
    die(`File too large for guest mode (${(stat.size / 1024 / 1024).toFixed(1)}MB). Limit is 50MB. Set AUDIOCESS_API_KEY for up to 2GB.`, {
      upgradeUrl: "https://audiocess.app/dashboard?tab=api",
    });
  }
  const data = fs.readFileSync(filePath);
  return { blob: new Blob([data]), filename: path.basename(filePath) };
}

// ──────────────────────────────────────────────────────────────────────────────
// Authenticated mode helpers
// ──────────────────────────────────────────────────────────────────────────────

async function authUpload(filePath) {
  const { blob, filename } = readFileAsBlob(filePath);
  const form = new FormData();
  form.append("file", blob, filename);
  return api("/api/v1/upload", { method: "POST", body: form });
}

async function pollJob(jobId, { timeoutMs = 120000, intervalMs = 1500 } = {}) {
  const start = Date.now();
  let lastStatus = "";
  while (Date.now() - start < timeoutMs) {
    const job = await api(`/api/v1/jobs/${jobId}`);
    lastStatus = job.status;
    if (job.status === "completed") return job;
    if (job.status === "failed") die(`Job failed: ${job.errorMessage || "unknown error"}`, { jobId });
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  die(`Job ${jobId} did not complete within ${timeoutMs}ms (last status: ${lastStatus})`, { jobId });
}

// v1 /jobs/:id/edit expects a flat payload: { operation, start, end, duration, gain_db }.
// `operation` is a string from: trim | fadeIn | fadeOut | normalize | volume | reverse |
// noiseRemoval | broadcastCompress | applyEQ | applyCompressor.
async function authEdit(jobId, payload) {
  const result = await api(`/api/v1/jobs/${jobId}/edit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  // The edit route currently completes synchronously and returns the new job id.
  const newJobId = result.job_id || result.jobId || jobId;
  return { ...result, job_id: newJobId, jobId: newJobId };
}

async function authConvert(jobId, format, sampleRate) {
  const body = { format };
  if (sampleRate) body.sample_rate = sampleRate;
  const result = await api(`/api/v1/jobs/${jobId}/convert`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const newJobId = result.job_id || result.jobId || jobId;
  return pollJob(newJobId);
}

// ──────────────────────────────────────────────────────────────────────────────
// Anonymous mode helpers
// ──────────────────────────────────────────────────────────────────────────────

async function anonInfo(filePath) {
  const { blob, filename } = readFileAsBlob(filePath);
  const form = new FormData();
  form.append("file", blob, filename);
  return api("/api/anon/info", { method: "POST", body: form });
}

async function anonProcess(fields) {
  return uploadMultipart("/api/anon/process", fields);
}

async function anonEdit(sessionToken, operation) {
  return api("/api/anon/edit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionToken, operation }),
  });
}

async function downloadResult({ jobId, downloadToken, downloadUrl, filename, outputPath }) {
  let url;
  if (downloadUrl) url = downloadUrl.startsWith("http") ? downloadUrl : `${BASE}${downloadUrl}`;
  else if (downloadToken) url = `${BASE}/api/anon/download/${downloadToken}`;
  else if (jobId) url = `${BASE}/api/v1/jobs/${jobId}/download`;
  else die("downloadResult requires jobId, downloadToken, or downloadUrl");

  const res = await fetch(url, { headers: AUTH });
  if (!res.ok) die(`Download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const safeName = filename || "audiocess-output.bin";
  const dest = outputPath || path.join(process.cwd(), safeName);
  fs.writeFileSync(dest, buf);
  return { path: dest, size: buf.length };
}

// ──────────────────────────────────────────────────────────────────────────────
// Helpers shared between modes
// ──────────────────────────────────────────────────────────────────────────────

function looksLikeJobId(s) {
  return typeof s === "string" && /^[a-zA-Z0-9_-]{6,}$/.test(s) && !fs.existsSync(s);
}

function looksLikeSessionToken(s) {
  // sessionTokens are UUIDs
  return typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

async function resolveInputToJob(input) {
  // Authenticated mode: upload file or accept jobId
  if (looksLikeJobId(input) && !fs.existsSync(input)) {
    return { jobId: input, fromFile: false };
  }
  const job = await authUpload(input);
  return { jobId: job.job_id || job.jobId || job.id, fromFile: true };
}

async function resolveInputToSession(input) {
  if (looksLikeSessionToken(input)) return { sessionToken: input };
  const info = await anonInfo(input);
  return { sessionToken: info.sessionToken, info };
}

function aiGate(command) {
  if (AI_COMMANDS.has(command) && !KEY) {
    die(
      `'${command}' is an AI feature that requires an AudioCess API key. ` +
      `Set AUDIOCESS_API_KEY (sk-ac-...) from your dashboard. ` +
      `Pro ($7/mo) includes AI transcription, analysis, and tagging.`,
      { upgradeUrl: "https://audiocess.app/dashboard?tab=api", aiFeatureGated: true }
    );
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Commands
// ──────────────────────────────────────────────────────────────────────────────

const COMMANDS = {
  async me() {
    if (!KEY) {
      const status = await api("/api/anon/status");
      return out({ command: "me", anonymous: true, ...status });
    }
    return out({ command: "me", ...(await api("/api/v1/me")) });
  },

  async quota() {
    const status = await api("/api/anon/status");
    return out({ command: "quota", ...status });
  },

  async upload([file]) {
    if (!file) die("usage: upload <file>");
    if (KEY) {
      const job = await authUpload(file);
      return out({ command: "upload", jobId: job.job_id || job.jobId || job.id, ...job });
    }
    const info = await anonInfo(file);
    return out({ command: "upload", sessionToken: info.sessionToken, info });
  },

  async metadata([input]) {
    if (!input) die("usage: metadata <file|jobId>");
    if (KEY) {
      const { jobId } = await resolveInputToJob(input);
      const meta = await api(`/api/v1/jobs/${jobId}/metadata`);
      return out({ command: "metadata", jobId, ...meta });
    }
    const { info } = await resolveInputToSession(input);
    return out({ command: "metadata", ...(info || {}) });
  },

  async convert([input, format, sampleRateStr]) {
    if (!input || !format) die("usage: convert <file|jobId|sessionToken> <format> [sampleRate]");
    const sampleRate = sampleRateStr ? parseInt(sampleRateStr, 10) : undefined;
    if (KEY) {
      const { jobId } = await resolveInputToJob(input);
      const job = await authConvert(jobId, format, sampleRate);
      const finalId = job.id || job.job_id || jobId;
      return out({ command: "convert", jobId: finalId, downloadUrl: `${BASE}/api/v1/jobs/${finalId}/download`, ...job });
    }
    // Anonymous: re-use /process endpoint
    let sessionToken;
    if (looksLikeSessionToken(input)) sessionToken = input;
    else {
      const info = await anonInfo(input);
      sessionToken = info.sessionToken;
    }
    const fields = { sessionToken, outputFormat: format };
    if (sampleRate) fields.outputSampleRate = sampleRate;
    const result = await anonProcess(fields);
    return out({
      command: "convert",
      sessionToken,
      downloadToken: result.token,
      downloadUrl: `${BASE}/api/anon/download/${result.token}`,
      ...result,
    });
  },

  async trim([input, startStr, endStr]) {
    if (!input || startStr === undefined || endStr === undefined) die("usage: trim <file|jobId|sessionToken> <startSec> <endSec>");
    const operation = { type: "trim", startSec: parseFloat(startStr), endSec: parseFloat(endStr) };
    return runEdit(input, operation, "trim");
  },

  async normalize([input]) {
    if (!input) die("usage: normalize <file|jobId|sessionToken>");
    return runEdit(input, { type: "normalize" }, "normalize");
  },

  async "fade-in"([input, durationStr]) {
    if (!input || !durationStr) die("usage: fade-in <file|jobId|sessionToken> <durationSec>");
    return runEdit(input, { type: "fadeIn", durationSec: parseFloat(durationStr) }, "fade-in");
  },

  async "fade-out"([input, durationStr]) {
    if (!input || !durationStr) die("usage: fade-out <file|jobId|sessionToken> <durationSec>");
    // totalDurationSec is required by the API; fetch from session/metadata first.
    return runEdit(input, { type: "fadeOut", durationSec: parseFloat(durationStr) }, "fade-out", true);
  },

  async volume([input, gainStr]) {
    if (!input || !gainStr) die("usage: volume <file|jobId|sessionToken> <gainDb>");
    return runEdit(input, { type: "volume", gainDb: parseFloat(gainStr) }, "volume");
  },

  async reverse([input]) {
    if (!input) die("usage: reverse <file|jobId|sessionToken>");
    return runEdit(input, { type: "reverse" }, "reverse");
  },

  async status([jobId]) {
    if (!jobId) die("usage: status <jobId>");
    if (!KEY) die("status command requires AUDIOCESS_API_KEY (anonymous mode uses download tokens instead).");
    const job = await pollJob(jobId);
    return out({ command: "status", ...job });
  },

  async download([id, outputPath]) {
    if (!id) die("usage: download <jobId|downloadToken> [outputPath]");
    let result;
    if (KEY && looksLikeJobId(id) && !looksLikeSessionToken(id)) {
      // Try as authenticated job first
      try {
        const job = await api(`/api/v1/jobs/${id}`);
        if (job.status !== "completed") die(`Job ${id} is not complete (status: ${job.status})`);
        result = await downloadResult({ jobId: id, filename: job.outputFilename || job.originalFilename, outputPath });
      } catch (e) {
        // Fall through to anonymous token
        result = await downloadResult({ downloadToken: id, outputPath });
      }
    } else {
      result = await downloadResult({ downloadToken: id, outputPath });
    }
    return out({ command: "download", ...result });
  },

  async transcribe([jobId]) {
    aiGate("transcribe");
    if (!jobId) die("usage: transcribe <jobId>");
    const result = await api(`/api/v1/jobs/${jobId}/transcribe`, { method: "POST" });
    return out({ command: "transcribe", jobId, ...result });
  },

  async analyze([jobId]) {
    aiGate("analyze");
    if (!jobId) die("usage: analyze <jobId>");
    const result = await api(`/api/v1/jobs/${jobId}/analyze`, { method: "POST" });
    return out({ command: "analyze", jobId, ...result });
  },

  async tag([jobId]) {
    aiGate("tag");
    if (!jobId) die("usage: tag <jobId>");
    const result = await api(`/api/v1/jobs/${jobId}/tag`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    return out({ command: "tag", jobId, ...result });
  },

  async help() {
    console.log(`AudioCess skill CLI

Mode: ${KEY ? "authenticated (full plan tier)" : "anonymous guest (3 files/day, 50MB, non-AI ops only)"}
Base: ${BASE}

Commands:
  me                                      Show account + quota
  quota                                   Show guest quota (no key required)
  upload <file>                           Upload a file
  metadata <file|jobId>                   Read metadata tags
  convert <input> <format> [sampleRate]   Convert format (mp3|wav|flac|ogg|aac)
  trim <input> <startSec> <endSec>        Trim a range
  normalize <input>                       Loudness normalize (EBU R128)
  fade-in <input> <durationSec>
  fade-out <input> <durationSec>
  volume <input> <gainDb>                 Change gain in dB
  reverse <input>
  status <jobId>                          Poll until completed (auth only)
  download <jobIdOrToken> [outputPath]
  transcribe <jobId>                      AI — requires AUDIOCESS_API_KEY
  analyze <jobId>                         AI — requires AUDIOCESS_API_KEY
  tag <jobId>                             AI — requires AUDIOCESS_API_KEY

For full docs see https://github.com/audiocess/audiocess-skills`);
  },
};

async function runEdit(input, operation, label, _needsTotalDuration = false) {
  if (KEY) {
    const { jobId } = await resolveInputToJob(input);
    // Remap internal operation shape -> v1 /jobs/:id/edit flat payload.
    const v1Payload = { operation: operation.type };
    if (operation.startSec !== undefined) v1Payload.start = operation.startSec;
    if (operation.endSec !== undefined) v1Payload.end = operation.endSec;
    if (operation.durationSec !== undefined) v1Payload.duration = operation.durationSec;
    if (operation.gainDb !== undefined) v1Payload.gain_db = operation.gainDb;
    const job = await authEdit(jobId, v1Payload);
    const newJobId = job.job_id || job.jobId || jobId;
    return out({
      command: label,
      jobId: newJobId,
      sourceJobId: jobId,
      downloadUrl: job.download_url || `${BASE}/api/v1/jobs/${newJobId}/download`,
      ...job,
    });
  }
  let sessionToken, info;
  if (looksLikeSessionToken(input)) {
    sessionToken = input;
  } else {
    const r = await anonInfo(input);
    sessionToken = r.sessionToken;
    info = r;
  }
  if (needsTotalDuration && info) {
    operation.totalDurationSec = (info.duration || 0) / 1000;
  } else if (needsTotalDuration) {
    die("fade-out requires uploading the file (not just a sessionToken) so we can read its duration.");
  }
  const result = await anonEdit(sessionToken, operation);
  return out({
    command: label,
    sessionToken,
    downloadToken: result.token,
    downloadUrl: `${BASE}/api/anon/download/${result.token}`,
    ...result,
  });
}

const [cmd, ...args] = process.argv.slice(2);
if (!cmd || cmd === "-h" || cmd === "--help") {
  COMMANDS.help();
  process.exit(0);
}
const handler = COMMANDS[cmd];
if (!handler) die(`Unknown command: ${cmd}. Run 'audiocess help' for available commands.`);
handler(args).catch((e) => die(e?.message || String(e)));
