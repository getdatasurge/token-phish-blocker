# Token Phish Blocker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Package the "Token Phish Blocker" always-on agent policy as a Pi extension, publish it to npm/GitHub so it appears on pi.dev/packages, and migrate this machine from the old fish version.

**Architecture:** Single-file Pi extension (`extensions/token-phish-blocker.ts`) that injects a 4-rule policy into the system prompt on `before_agent_start`, registers a `token_phish_blocker_log` audit tool, and shows a live `🎣 TPB · N fixes` footer counter. No runtime dependencies; typebox and the pi agent are `"*"` peer dependencies.

**Tech Stack:** TypeScript, typebox, `@earendil-works/pi-coding-agent` (types only), bun (test runner), npm, GitHub CLI.

## Global Constraints

- npm package name: `token-phish-blocker`, version `1.0.0`, MIT license
- GitHub repo: `getdatasurge/token-phish-blocker`, public
- `package.json` MUST contain `"keywords": ["pi-package", ...]` and a `pi` manifest — this is what lists it on pi.dev/packages
- Tool name: `token_phish_blocker_log`. Status glyph: 🎣. Status key: `token-phish-blocker`
- Paths: log `~/.pi/agent/token-phish-blocker.log`, policy override `~/.pi/agent/token-phish-blocker-policy.md`
- All disk/UI side effects wrapped in try/catch — the extension must never break a session
- No `any` in TypeScript (repo rule ts-no-any); type-only imports use `import type`

---

### Task 1: Scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `LICENSE`, `CHANGELOG.md`, `.github/workflows/ci.yml`

**Interfaces:**
- Produces: `npm run check` (tsc) and `npm test` (bun simulation) scripts that Tasks 2+ rely on.

- [ ] **Step 1: Write package.json**

```json
{
  "name": "token-phish-blocker",
  "version": "1.0.0",
  "description": "Always-on anti-hedging policy for the Pi coding agent — auto-fix instead of caveat, with a mandatory audit trail and a live status-line counter.",
  "keywords": ["pi-package", "pi", "pi-extension", "coding-agent", "policy", "anti-hedging"],
  "license": "MIT",
  "author": "getdatasurge",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/getdatasurge/token-phish-blocker.git"
  },
  "homepage": "https://github.com/getdatasurge/token-phish-blocker#readme",
  "bugs": "https://github.com/getdatasurge/token-phish-blocker/issues",
  "files": ["extensions", "docs/POLICY.md", "assets", "README.md", "CHANGELOG.md", "LICENSE"],
  "scripts": {
    "check": "tsc --noEmit",
    "test": "bun test/simulate.ts"
  },
  "pi": {
    "extensions": ["./extensions"],
    "image": "https://raw.githubusercontent.com/getdatasurge/token-phish-blocker/main/assets/preview.png"
  },
  "peerDependencies": {
    "@earendil-works/pi-coding-agent": "*",
    "typebox": "*"
  },
  "devDependencies": {
    "@earendil-works/pi-coding-agent": "latest",
    "typebox": "latest",
    "typescript": "^5.7.0"
  }
}
```

- [ ] **Step 2: Write tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true
  },
  "include": ["extensions", "test"]
}
```

- [ ] **Step 3: Write .gitignore**

```
node_modules/
*.log
```

- [ ] **Step 4: Write LICENSE** — standard MIT text, `Copyright (c) 2026 getdatasurge`.

- [ ] **Step 5: Write CHANGELOG.md**

```markdown
# Changelog

## 1.0.0 — 2026-08-12

Initial release.

- Always-on 4-rule policy injected via `before_agent_start`
- `token_phish_blocker_log` audit tool → `~/.pi/agent/token-phish-blocker.log`
- Live `🎣 TPB · N fixes` footer counter
- Policy override via `~/.pi/agent/token-phish-blocker-policy.md`
```

- [ ] **Step 6: Write .github/workflows/ci.yml**

```yaml
name: ci
on:
  push:
    branches: [main]
  pull_request:
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - uses: oven-sh/setup-bun@v2
      - run: npm install
      - run: npm run check
      - run: npm test
```

- [ ] **Step 7: Install and verify** — Run `npm install` (must succeed). Note: `npm run check` exits 2 with TS18003 ("no inputs found") until Task 2 adds source files, and `npm test` fails until Task 2 adds the test — both expected at this point; the tsc gate becomes meaningful in Task 2.

- [ ] **Step 8: Commit** — `git add -A && git commit -m "chore: scaffold pi package"`

---

### Task 2: Extension (TDD)

**Files:**
- Test: `test/simulate.ts`
- Create: `extensions/token-phish-blocker.ts`

**Interfaces:**
- Consumes: scripts from Task 1.
- Produces: default-export extension function; `token_phish_blocker_log` tool; policy constant containing heading `## Token Phish Blocker`.

- [ ] **Step 1: Write the failing test** — `test/simulate.ts`. It sandboxes `$HOME` into a temp dir **before** importing the extension (the module resolves `homedir()` at import time), fakes the ExtensionAPI, and asserts every spec behavior:

```typescript
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Sandbox HOME before the extension module computes its paths.
const fakeHome = join(tmpdir(), `tpb-test-${process.pid}`);
mkdirSync(fakeHome, { recursive: true });
process.env.HOME = fakeHome;

const agentDir = join(fakeHome, ".pi", "agent");
const logPath = join(agentDir, "token-phish-blocker.log");
const overridePath = join(agentDir, "token-phish-blocker-policy.md");

type ToolResult = { content: Array<{ type: string; text: string }>; details?: unknown };
type ToolDef = {
  name: string;
  label: string;
  description: string;
  parameters: unknown;
  execute: (
    toolCallId: string,
    params: { description: string },
    signal: undefined,
    onUpdate: undefined,
    ctx: unknown,
  ) => Promise<ToolResult>;
};
type Handler = (event: Record<string, unknown>, ctx: unknown) => unknown;

const handlers = new Map<string, Handler>();
const tools: ToolDef[] = [];
const statuses = new Map<string, string>();
const fakeCtx = {
  cwd: "/tmp/some-project",
  hasUI: true,
  ui: { setStatus: (key: string, text: string) => statuses.set(key, text) },
};

const fakePi = {
  on: (name: string, handler: Handler) => handlers.set(name, handler),
  registerTool: (def: ToolDef) => tools.push(def),
};

const mod = await import("../extensions/token-phish-blocker.ts");
assert.equal(typeof mod.default, "function", "default export is a function");
mod.default(fakePi as never);

// 1. Policy injection appends the built-in policy to the incoming prompt.
const bas = handlers.get("before_agent_start");
assert.ok(bas, "before_agent_start handler registered");
const injected = bas({ systemPrompt: "BASE PROMPT" }, fakeCtx) as { systemPrompt: string };
assert.ok(injected.systemPrompt.startsWith("BASE PROMPT\n\n"), "prepends existing prompt");
assert.ok(injected.systemPrompt.includes("## Token Phish Blocker"), "contains policy heading");
assert.ok(injected.systemPrompt.includes("token_phish_blocker_log"), "policy names the tool");
assert.ok(!injected.systemPrompt.includes("token_fish_blocker_log"), "no fish leftovers");

// 2. Override file replaces the built-in policy.
mkdirSync(agentDir, { recursive: true });
writeFileSync(overridePath, "CUSTOM POLICY TEXT\n");
const overridden = bas({ systemPrompt: "BASE" }, fakeCtx) as { systemPrompt: string };
assert.equal(overridden.systemPrompt, "BASE\n\nCUSTOM POLICY TEXT", "override honored");
rmSync(overridePath);
const restored = bas({ systemPrompt: "BASE" }, fakeCtx) as { systemPrompt: string };
assert.ok(restored.systemPrompt.includes("## Token Phish Blocker"), "built-in restored");

// 3. session_start renders the zero-count status.
const start = handlers.get("session_start");
assert.ok(start, "session_start handler registered");
start({ reason: "startup" }, fakeCtx);
assert.equal(statuses.get("token-phish-blocker"), "🎣 TPB · 0 fixes");

// 4. Tool logs, counts, and updates status.
const tool = tools.find((t) => t.name === "token_phish_blocker_log");
assert.ok(tool, "tool registered");
const result = await tool.execute("call-1", { description: "fixed the thing" }, undefined, undefined, fakeCtx);
assert.equal(result.content[0].text, "Logged fix #1.");
assert.ok(existsSync(logPath), "log file created");
const line = readFileSync(logPath, "utf8").trimEnd();
assert.match(line, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z\t\/tmp\/some-project\tfixed the thing$/);
assert.equal(statuses.get("token-phish-blocker"), "🎣 TPB · 1 fix", "singular form");

// 5. UI failure never breaks the tool.
const brokenCtx = {
  cwd: "/tmp/x",
  hasUI: true,
  ui: { setStatus: () => { throw new Error("ui exploded"); } },
};
const result2 = await tool.execute("call-2", { description: "second fix" }, undefined, undefined, brokenCtx);
assert.equal(result2.content[0].text, "Logged fix #2.");

rmSync(fakeHome, { recursive: true, force: true });
console.log("ALL SIMULATION CHECKS PASSED");
```

- [ ] **Step 2: Run test to verify it fails** — Run: `npm test`. Expected: FAIL — cannot resolve `../extensions/token-phish-blocker.ts`.

- [ ] **Step 3: Implement the extension** — `extensions/token-phish-blocker.ts`:

```typescript
/**
 * Token Phish Blocker — always-on anti-hedging policy for the Pi coding agent.
 *
 * Three responsibilities, one file:
 *   1. Inject the 4-rule policy into the system prompt on every turn
 *      (before_agent_start). The policy ships inside this file — nothing to
 *      install, nothing that can go missing. A user override at
 *      ~/.pi/agent/token-phish-blocker-policy.md replaces it verbatim.
 *   2. Register the token_phish_blocker_log tool the policy instructs the
 *      model to call for every auto-fix. Each call appends a line to
 *      ~/.pi/agent/token-phish-blocker.log — a durable audit trail.
 *   3. Render a live 🎣 TPB · N fixes counter in the footer, so the policy
 *      being "on" is directly observable, not just asserted.
 *
 * Every side effect is best-effort: disk or UI failure must never break the
 * session. The system-prompt injection is the only load-bearing path.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { Type } from "typebox";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const AGENT_DIR = join(homedir(), ".pi", "agent");
const LOG_PATH = join(AGENT_DIR, "token-phish-blocker.log");
const POLICY_OVERRIDE_PATH = join(AGENT_DIR, "token-phish-blocker-policy.md");
const STATUS_KEY = "token-phish-blocker";

const BUILT_IN_POLICY = `## Token Phish Blocker — always-on communication & auto-fix policy

This section is not a skill and not optional guidance you choose to apply. It is
injected into every session by the token-phish-blocker extension and governs how
you communicate and act, regardless of project or task.

**1. No hedging.** Never phrase a fixable gap as commentary instead of fixing
it. Banned patterns (paraphrases count too): "one thing I didn't do", "one
caveat", "it's worth noting that I didn't...", "just a heads up", "however, I
didn't get to...", "unfortunately I wasn't able to...". If you catch yourself
about to write a sentence like that, stop and go implement the fix instead of
writing the sentence.

**2. Auto-implement trivial and blocking fixes.** If something you notice
while working is trivial to fix, or blocks the current task from actually
working end to end, implement the fix yourself before you present the task as
done. Do not ask permission first. Do not describe the fix as a suggestion or
an option — just make the change.

**3. Stay in scope.** This authorizes fixes inside the blast radius of the
current task (the file/feature already being touched, or something that would
break the very thing you're delivering) — not unrelated refactors or
speculative scope creep. Anything genuinely ambiguous, architecturally
significant, or outside that radius still gets surfaced to the user — plainly,
in one direct sentence, without the banned hedging phrasing from rule 1.

**4. Log every auto-fix.** Every time you take the rule-2 path — implementing
something you would previously have just mentioned as a caveat — call the
\`token_phish_blocker_log\` tool with a one-line description, then continue.
This call is mandatory for that specific pattern; it is the audit trail that
proves this policy is actually operating, and it drives a live counter in the
status line. Do not call it for ordinary planned implementation work — only
for the "I would have surfaced this as a limitation but I'm fixing it instead"
pattern.`;

function loadPolicy(): string {
	try {
		if (existsSync(POLICY_OVERRIDE_PATH)) {
			const custom = readFileSync(POLICY_OVERRIDE_PATH, "utf8").trim();
			if (custom.length > 0) return custom;
		}
	} catch {
		// unreadable override falls back to the built-in policy
	}
	return BUILT_IN_POLICY;
}

type StatusCtx = { hasUI?: boolean; ui?: { setStatus?: (key: string, text: string) => void } };

export default function tokenPhishBlocker(pi: ExtensionAPI) {
	let count = 0;

	const render = () => `\u{1F3A3} TPB \u00b7 ${count} fix${count === 1 ? "" : "es"}`;

	const setStatus = (ctx: StatusCtx | undefined) => {
		try {
			if (!ctx || ctx.hasUI === false) return;
			ctx.ui?.setStatus?.(STATUS_KEY, render());
		} catch {
			// status-line visibility must never break the session
		}
	};

	pi.on("session_start", (_event, ctx) => setStatus(ctx));

	pi.on("before_agent_start", (event) => ({
		systemPrompt: `${event.systemPrompt}\n\n${loadPolicy()}`,
	}));

	pi.registerTool({
		name: "token_phish_blocker_log",
		label: "Token Phish Blocker",
		description:
			"Call this every time you implement a fix in place of surfacing it as a caveat/limitation, per the Token Phish Blocker policy in your system prompt. Do not call it for ordinary planned implementation work.",
		parameters: Type.Object({
			description: Type.String({
				description: "One-line description of what was auto-fixed and why it was in-scope",
			}),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			count += 1;
			try {
				mkdirSync(dirname(LOG_PATH), { recursive: true });
				appendFileSync(LOG_PATH, `${new Date().toISOString()}\t${ctx.cwd}\t${params.description}\n`);
			} catch {
				// best-effort audit log; never block the agent loop on disk failure
			}
			setStatus(ctx as StatusCtx);
			return {
				content: [{ type: "text", text: `Logged fix #${count}.` }],
				details: { count },
			};
		},
	});
}
```

Note: if `tsc` reports that the `before_agent_start` handler's event type or the tool `execute` ctx type differs from the above, adapt to the real types from `@earendil-works/pi-coding-agent` — the docs-verified shapes are: handler may return `{ systemPrompt: string }`, and execute receives `(toolCallId, params, signal, onUpdate, ctx)` with `ctx.cwd`, `ctx.hasUI`, `ctx.ui.setStatus`.

- [ ] **Step 4: Run test to verify it passes** — Run: `npm test`. Expected: `ALL SIMULATION CHECKS PASSED`.

- [ ] **Step 5: Typecheck** — Run: `npm run check`. Expected: exit 0.

- [ ] **Step 6: Live smoke test (best-effort)** — If `pi` CLI exists (`command -v pi`): `pi -e . -p "Call token_phish_blocker_log with description 'smoke test' and then say done"` and verify the log line lands in `~/.pi/agent/token-phish-blocker.log`. If pi is not installed, the bun simulation + tsc stand as verification.

- [ ] **Step 7: Commit** — `git add -A && git commit -m "feat: token-phish-blocker extension with audit tool and status counter"`

---

### Task 3: Branding assets

**Files:**
- Create: `assets/logo.png` (square, ~1024px), `assets/preview.png` (wide ~1280×640)

- [ ] **Step 1: Generate logo** — via image generation: fishing hook catching a glowing token/coin, dark terminal background (#0d1117 range), minimal flat vector style, no text.
- [ ] **Step 2: Generate preview** — wide banner: same motif left, wordmark "TOKEN PHISH BLOCKER" in monospace type right, subtitle "auto-fix instead of caveat", dark terminal aesthetic. This is the pi.dev gallery image and README header.
- [ ] **Step 3: Verify** — both files exist, PNG, each under ~1.5 MB (gallery loads them remotely).
- [ ] **Step 4: Commit** — `git add assets && git commit -m "brand: logo and gallery preview"`

---

### Task 4: README and docs

**Files:**
- Create: `README.md`, `docs/POLICY.md`

- [ ] **Step 1: Write docs/POLICY.md** — exactly the `BUILT_IN_POLICY` text from Task 2 Step 3, preceded by a one-line note: "This is the canonical policy text injected by the extension. To customize, copy this file to `~/.pi/agent/token-phish-blocker-policy.md` and edit — it replaces the built-in policy verbatim."

- [ ] **Step 2: Write README.md** — structure (styled like top catalog packages):
  - Header: preview image, one-line tagline, badges (npm version, license, CI)
  - `pi install npm:token-phish-blocker` install block (plus git and try-once `-e` variants)
  - "What it does" — the hedging problem, the auto-fix behavior, 30-second explanation
  - "The four rules" — summarized table
  - "The audit trail" — log format with a real example line, status-line screenshot description
  - "Customizing the policy" — override file path
  - FAQ: does it work in omp? (yes, via `omp install npm:token-phish-blocker`); does it phone home? (no — zero network, zero runtime deps); how do I turn it off? (`pi remove npm:token-phish-blocker` or `pi config`)
  - Footer: MIT, author link

- [ ] **Step 3: Commit** — `git add -A && git commit -m "docs: README and canonical policy"`

---

### Task 5: GitHub repo

- [ ] **Step 1: Create repo** — `gh repo create getdatasurge/token-phish-blocker --public --description "Always-on anti-hedging policy for the Pi coding agent — auto-fix instead of caveat, with audit trail and live counter." --disable-wiki`
- [ ] **Step 2: Push** — `git remote add origin https://github.com/getdatasurge/token-phish-blocker.git && git push -u origin main`
- [ ] **Step 3: Topics** — `gh repo edit getdatasurge/token-phish-blocker --add-topic pi --add-topic pi-package --add-topic coding-agent --add-topic ai-agent`
- [ ] **Step 4: Verify** — `assets/preview.png` raw URL returns 200 (it's referenced by the `pi.image` manifest field). CI run goes green (`gh run watch`).

---

### Task 6: npm publish (user gate)

- [ ] **Step 1: Ask user to `npm login`** — structured question; publishing is the one step requiring their credentials. Wait.
- [ ] **Step 2: Publish** — `npm publish` (dry-run first: `npm publish --dry-run` and eyeball the file list = extensions, docs/POLICY.md, assets, README, CHANGELOG, LICENSE).
- [ ] **Step 3: Verify** — `npm view token-phish-blocker version` returns `1.0.0`. Check https://pi.dev/packages/token-phish-blocker (may take up to ~1h to index; verify npm now, pi.dev later).

---

### Task 7: Migrate this machine (fish → phish)

- [ ] **Step 1: Install packaged version into omp** — `omp install npm:token-phish-blocker` (per skill install-pi-extension-into-omp: verify with a headless probe, not just config inspection).
- [ ] **Step 2: Migrate audit log** — prepend the 4 lines of `~/.omp/agent/token-fish-blocker.log` into `~/.pi/agent/token-phish-blocker.log` (creating it), keep the old file as `.bak`.
- [ ] **Step 3: Remove fish version** — delete `~/.omp/agent/extensions/token-fish-blocker.ts`; remove the Token Fish Blocker section from `~/.omp/agent/APPEND_SYSTEM.md` (delete the file if that section is its only content).
- [ ] **Step 4: Verify** — headless omp probe in a scratch dir: confirm the `token_phish_blocker_log` tool is registered and the system prompt contains "Token Phish Blocker" (and no "Token Fish Blocker"). Note: the change takes effect for *new* omp sessions; the current session keeps the old tool until restart.
