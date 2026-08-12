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

// 6. TPB_NO_STATUS=1 hides the counter; logging and counting still work.
statuses.clear();
process.env.TPB_NO_STATUS = "1";
start({ reason: "startup" }, fakeCtx);
assert.equal(statuses.size, 0, "no status render when opted out");
const result3 = await tool.execute("call-3", { description: "third fix" }, undefined, undefined, fakeCtx);
assert.equal(result3.content[0].text, "Logged fix #3.");
assert.equal(statuses.size, 0, "tool call renders no status when opted out");
assert.equal(readFileSync(logPath, "utf8").trim().split("\n").length, 3, "all three fixes logged");
delete process.env.TPB_NO_STATUS;
start({ reason: "startup" }, fakeCtx);
assert.equal(statuses.get("token-phish-blocker"), "🎣 TPB · 3 fixes", "status resumes when re-enabled");

rmSync(fakeHome, { recursive: true, force: true });
console.log("ALL SIMULATION CHECKS PASSED");
