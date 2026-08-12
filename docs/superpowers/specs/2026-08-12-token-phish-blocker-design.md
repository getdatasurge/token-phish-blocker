# Token Phish Blocker — Design Spec

Date: 2026-08-12
Status: Approved (brainstorming session, this repo)

## What

`token-phish-blocker` — a Pi extension packaging the always-on "no hedging, auto-fix instead of caveat" agent policy (previously a machine-local omp setup named "Token Fish Blocker") for distribution via npm and the [pi.dev package catalog](https://pi.dev/packages).

Install: `pi install npm:token-phish-blocker`

## Why

The existing implementation lives in two machine-local files (`~/.omp/agent/APPEND_SYSTEM.md` + `~/.omp/agent/extensions/token-fish-blocker.ts`) and cannot be shared. Packaging it makes the policy one-command installable for any Pi user, and self-containing the policy removes the "POLICY FILE MISSING" failure mode entirely.

## Naming and branding

- npm package / GitHub repo: **token-phish-blocker** (`getdatasurge/token-phish-blocker`, public, MIT)
- Product name: **Token Phish Blocker** (TPB)
- Tool name: `token_phish_blocker_log`
- Status glyph: 🎣 (fishing hook)
- Visual identity: fishing hook catching a token/coin, dark terminal aesthetic, monospace-styled — consistent with successful Pi/terminal tooling
- Assets: `assets/logo.png` (square logo), `assets/preview.png` (wide gallery/README header image), referenced by raw.githubusercontent.com URLs

## Architecture

One extension file, `extensions/token-phish-blocker.ts`, no runtime dependencies, types-only import from `@earendil-works/pi-coding-agent` (declared as `"*"` peerDependency per Pi packaging docs).

### 1. Policy injection

- Handler on `before_agent_start` returns `{ systemPrompt: event.systemPrompt + "\n\n" + policy }`.
- The 4-rule policy text is an embedded constant (rewritten from the fish original: renamed, and machine-local phrasing like "on this machine" replaced with package-appropriate phrasing).
- Override: if `~/.pi/agent/token-phish-blocker-policy.md` exists and is non-empty, its content replaces the built-in policy verbatim. This is the entire configuration surface.

The 4 rules (content ported from the proven APPEND_SYSTEM.md):
1. **No hedging** — banned caveat phrasings; fix instead of writing the sentence.
2. **Auto-implement trivial and blocking fixes** — before presenting work as done, without asking permission.
3. **Stay in scope** — blast radius of the current task only; ambiguous/architectural findings surfaced plainly in one sentence.
4. **Log every auto-fix** — mandatory `token_phish_blocker_log` call for every rule-2 fix; not for ordinary planned work.

### 2. Audit tool

- `pi.registerTool` → `token_phish_blocker_log(description: string)`.
- Appends `ISO-timestamp \t ctx.cwd \t description` to `~/.pi/agent/token-phish-blocker.log` (mkdir -p, append, best-effort — disk failure never blocks the agent loop).
- Returns `Logged fix #N.` with `details: { count }`.
- Approval mode: read-safe (no confirmation prompt), matching the fish original.

### 3. Live proof (status line)

- `ctx.ui.setStatus("token-phish-blocker", "🎣 TPB · N fix(es)")`.
- Refreshed on `session_start`, `session_switch`, `session_branch`, and after every tool call.
- Guarded by `ctx.hasUI`; all UI errors swallowed.

### Error-handling philosophy

Ported unchanged from the fish version: every side effect (disk, UI) is wrapped so the policy can never break a session. The system-prompt injection is the only load-bearing path.

## Repo layout

```
token-phish-blocker/
├── extensions/token-phish-blocker.ts
├── assets/logo.png
├── assets/preview.png
├── docs/POLICY.md              # canonical policy text (source for user overrides)
├── docs/superpowers/specs/     # this spec
├── README.md                   # branded header image, badges, install, 4 rules,
│                               # audit trail, status line, policy override, FAQ
├── CHANGELOG.md
├── LICENSE                     # MIT
├── package.json
├── tsconfig.json
├── .gitignore
└── .github/workflows/ci.yml    # tsc --noEmit on push/PR
```

`package.json` essentials:

```json
{
  "name": "token-phish-blocker",
  "version": "1.0.0",
  "keywords": ["pi-package", "pi", "pi-extension", "agent", "policy"],
  "license": "MIT",
  "repository": "github:getdatasurge/token-phish-blocker",
  "pi": {
    "extensions": ["./extensions"],
    "image": "https://raw.githubusercontent.com/getdatasurge/token-phish-blocker/main/assets/preview.png"
  },
  "peerDependencies": { "@earendil-works/pi-coding-agent": "*" }
}
```

The `pi-package` keyword + npm publish is what lists it on pi.dev/packages (auto-indexed).

## Verification

1. `tsc --noEmit` against real `@earendil-works/pi-coding-agent` types (devDependency).
2. Loader-faithful bun simulation (same technique that validated the fish original):
   - default export is a function; label set
   - `before_agent_start` return includes the built-in policy appended to the incoming systemPrompt
   - policy-override file honored when present, built-in restored when absent
   - tool registered; executing it appends a well-formed log line and increments the counter
   - status text renders `🎣 TPB · 0 fixes` → `🎣 TPB · 1 fix`
3. `pi -e .` live smoke test if the pi CLI is available locally.

## Rollout

1. Scaffold + implement + verify.
2. Generate branding assets.
3. Create `getdatasurge/token-phish-blocker` (public), push, set description/topics/social preview.
4. `npm publish` — requires user `npm login` (hard gate; pi.dev indexes from npm).
5. Migrate this machine: remove `~/.omp/agent/extensions/token-fish-blocker.ts` and the TFB section of `~/.omp/agent/APPEND_SYSTEM.md`; install the published package into omp; prepend the 4 existing `token-fish-blocker.log` entries into the new log.

## Non-goals

- No companion skill for non-Pi harnesses.
- No config beyond the single policy-override file.
- No telemetry, no network access, no additional tools.
