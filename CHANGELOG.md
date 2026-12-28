# Changes

The extension and the npm package carry the same number. Chrome updates the extension by itself, and `npx openbrowsable@latest` takes the newest package at each start.

## 0.1.2 (2026-12-28)

- On Windows, a screenshot or a recording of a tab that is not in front could leave the agent waiting for more than a minute. It comes at once now. If Chrome ever gives no picture, the agent is told so instead of waiting on.
- The first version that GitHub tested on macOS, Windows and Ubuntu and then published itself. npm shows the commit it came from.
- The README says what is tested and what is not. `SECURITY.md` says what OpenBrowsable connects to, writes and allows.

## 0.1.1 (2026-12-28)

- After "Turn it on", there is a prompt to copy into your agent, which then sets itself up. The command to do it by hand works in PowerShell too.
- The page says "ready" only once an agent has really connected.
- The icon shows "!" while OpenBrowsable is off, or if this copy of it cannot connect.
- A copy of the extension that did not come from the store says so, instead of waiting forever.
- Agents are told plainly that Chrome lets no extension use the Chrome Web Store.

## 0.1.0 (2026-12-27)

- The first version.
