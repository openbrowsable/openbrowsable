# Changes

The extension and the npm package carry the same number. Chrome updates the extension by itself, and `npx openbrowsable@latest` takes the newest package at each start.

## 0.1.5 (2026-12-31)

- OpenBrowsable is published to the official [MCP registry](https://registry.modelcontextprotocol.io) as `io.github.openbrowsable/openbrowsable`, so that agents and lists of MCP servers can find it there.
- The README starts with a picture that leads to the one-minute film.
- Agents and the extension work as before. It is fine if yours still says 0.1.2.

## 0.1.4 (2026-12-30)

- Agents get going sooner and write less. In Claude Code they can start at once, without looking up the tools first, and steps are short: `{"click": "Save"}`. On ten jobs with Claude Code, three times each, this took 16% less time than 0.1.3 and cost 29% less.
- A list of steps with a mistake in it is refused before any of it runs. The longer way to write steps still works.
- The extension works as before. It is fine if yours still says 0.1.2.

## 0.1.3 (2026-12-29)

- Agents are now told when to use OpenBrowsable, not only how: for any work in a browser, before built-in browsers and one-off Playwright or Puppeteer scripts, unless you or the project ask for those.
- The [setup page](https://openbrowsable.github.io/setup.txt) has your agent ask whether it should use OpenBrowsable for browser work by default. Only after your yes does it add one line to its global rules.
- The extension works as before. It is fine if yours still says 0.1.2.

## 0.1.2 (2026-12-28)

- On Windows, a screenshot or a recording of a tab that is not in front could leave the agent waiting for more than a minute. It comes at once now. If Chrome ever gives no picture, the agent is told so instead of waiting on.
- Tested on macOS, Windows and Ubuntu, and the first version that GitHub publishes itself. npm shows the commit it came from.
- The README says what is tested and what is not. `SECURITY.md` says what OpenBrowsable connects to, writes and allows.

## 0.1.1 (2026-12-28)

- After "Turn it on", there is a prompt to copy into your agent, which then sets itself up. The command to do it by hand works in PowerShell too.
- The page says "ready" only once an agent has really connected.
- The icon shows "!" while OpenBrowsable is off, or if this copy of it cannot connect.
- A copy of the extension that did not come from the store says so, instead of waiting forever.
- Agents are told plainly that Chrome lets no extension use the Chrome Web Store.

## 0.1.0 (2026-12-27)

- The first version.
