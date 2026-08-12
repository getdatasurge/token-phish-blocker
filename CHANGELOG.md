# Changelog

## 1.1.2 — 2026-08-12

- package.json: `type: module`, structured `author`/`bugs`, `engines.node`, matching other pi.dev catalog packages (e.g. pi-mcp-adapter, pi-mesh-extension)

## 1.1.1 — 2026-08-12

- README: pi.dev catalog badge and direct link

## 1.1.0 — 2026-08-12

- `TPB_NO_STATUS=1` hides the footer counter (policy injection and audit log unaffected)
- README: dedicated status-line section with examples and behavior table

## 1.0.0 — 2026-08-12

Initial release.

- Always-on 4-rule policy injected via `before_agent_start`
- `token_phish_blocker_log` audit tool → `~/.pi/agent/token-phish-blocker.log`
- Live `🎣 TPB · N fixes` footer counter
- Policy override via `~/.pi/agent/token-phish-blocker-policy.md`
