# OpenBrowsable

Let any MCP agent use the Chrome you already have open, with your logins, on your terms.

[![Three browser windows side by side, used by Claude Code, Antigravity and opencode at the same time. Each one works in its own tabs.](https://openbrowsable.github.io/film/launch.jpg)](https://openbrowsable.github.io/#demo)

[Watch the one-minute film](https://openbrowsable.github.io/#demo) · [Add to Chrome](https://chromewebstore.google.com/detail/afbpklgllckdeklhmldjpckmjjihmeoa) · [Set it up](#install)

Coding agents can write a change without ever seeing whether it works. With OpenBrowsable they can open the page, click through it and check, while you watch.

Tested with Claude Code, Antigravity and opencode. Cursor, Codex and anything else that speaks MCP over stdio should work too.

## What you get

- **Many agents, one browser.** Each agent gets its own tab group and sees nothing else. Drag a tab into a group to share it. Drag it out to take it back.
- **It starts working right away, and asks when it matters.** Opening and using a site needs no extra yes. Running code and typing passwords do, once per site. You can block sites, or be asked about every new one. The extension enforces this, so a web page cannot talk an agent out of it.
- **It keeps your profiles apart.** Name them Work and Personal, and tell the agent which one to use. If that one closes, the agent stops instead of moving to another.
- **Every action says what changed.** Agents get a short list of what is new, changed or gone, instead of having to look at the page again.
- **You can watch it work.** A tab an agent is working in gets a glowing border, a chip saying which agent it is, and a pointer that moves to whatever the agent clicks, drags or fills in. All three take their colour from the agent's tab group. They let your own clicks through, never appear in what the agent reads, and add nothing to the page's HTML. They fade when the agent has done nothing for about 15 seconds, and come back with its next action. If it is cut off they fade within five seconds.
- **Dialogs are handled.** `alert`, `confirm`, `prompt` and file pickers come back as something the agent can answer.
- **Clicks that would miss are refused.** If a cookie banner covers the button, the agent is told so, also when the button is in a frame.
- **It asks before it buys, sends, uploads or deletes.** Right before an agent presses something like "Place order", "Send" or "Delete", you are asked, every time, even on sites you always allow. You see the button, and the total or the text if the page shows one. Before an upload you see which files.
- **Handing over to you.** `ask_human` gives you the tab while you log in or solve a captcha. The agent cannot use that tab until you say you are done.
- **A log of what agents do**, in `~/.openbrowsable/audit`. The text they type and the code they run are left out, only their length is kept.

Everything runs on your machine. There is no server, no account and no open network port. The [privacy policy](https://openbrowsable.github.io/privacy.html) says what is read and where it goes.

## Install

Needs Node 20 or newer and Chrome 125 or newer (or another Chromium browser).

1. [Add the extension to Chrome](https://chromewebstore.google.com/detail/afbpklgllckdeklhmldjpckmjjihmeoa).
2. **Press "Turn it on"** on the page that opens. It says what agents can see and do. Until you press it, agents get nothing. Do this in each browser profile they may use. If you missed the page, click the puzzle piece in Chrome's toolbar, then OpenBrowsable.
3. Add it to your agent. It has to run on the same computer as Chrome, so not in the cloud. Paste this into it, and it sets itself up:

   ```text
   Set up OpenBrowsable for yourself, so that you can use my Chrome. Add it for all my projects, and keep my other MCP servers.

   Name: openbrowsable
   Command: npx openbrowsable@latest mcp
   Steps for each agent: https://openbrowsable.github.io/setup.txt

   Then tell me how to restart you.
   ```

   Or do it yourself. For Claude Code:

   ```bash
   claude mcp add --scope user openbrowsable npx openbrowsable@latest mcp
   ```

   For others, the command is `npx` with the arguments `-y`, `openbrowsable@latest` and `mcp`. If it does not start, run `npx -v` in a terminal first. If that fails, `npx` itself is broken. [What to do then](https://openbrowsable.github.io/setup.txt), also on Windows.

That is all. The first time your agent starts it, it sets up the browser's side by itself: it puts a small helper in `~/.openbrowsable`, and a file in the settings folder of each Chromium browser it finds, which lets this extension and no other start that helper. The extension connects by itself, at the latest after half a minute.

| Command | |
|---|---|
| `npx openbrowsable try` | opens example.com as an agent would, and shows what an agent gets |
| `npx openbrowsable doctor` | shows what is missing |
| `npx openbrowsable install` | sets up the browser's side without an agent |
| `npx openbrowsable uninstall` | removes it again. Take it out of your agents first, or the next one to start sets it up again. Your logs and recordings stay. |

If you set `OPENBROWSABLE_HOME` to keep all this in another folder, nothing is set up by itself. Run `install` with the same setting.

## Tools

| | |
|---|---|
| Tabs | `tabs` `navigate` `browsers` `viewport` |
| Reading | `snapshot` `find` `read_text` `screenshot` `console` `network` `wait` |
| Acting | `click` `type` `press` `fill` `hover` `drag` `scroll` `upload` `dialog` `eval` |
| Working together | `batch` `ask_human` `record` |

Elements can be given as a ref from a snapshot (`e12`) or by name (`button "Save"`), so an agent can send several steps in one `batch` without looking in between:

```json
{"steps": [{"open": "localhost:3000/cart"}, {"fill": {"Promo code": "SAVE20"}}, {"click": "Apply"}, {"wait": "Total"}]}
```

OpenBrowsable is also listed on [Glama](https://glama.ai/mcp/servers/openbrowsable/openbrowsable) and in the official [MCP registry](https://registry.modelcontextprotocol.io/?q=openbrowsable).

## Permissions

| Permission | Lets an agent | Asked about |
|---|---|---|
| read | open the site and see it | only if you want |
| act | also click, type and upload | only if you want |
| script | run its own JavaScript there | once per site |
| secrets | type, paste or drop into password fields | once per site |

"Allow for now" lasts until that agent disconnects. "Always allow" and "Block site" are kept, and can be changed in the panel behind the toolbar icon. Turn on "When an agent uses a new site" there to be asked about reading and acting too. A site set to "Read only" is always asked about before an agent clicks or types there.

Blocking a site, or setting it to "Read only", also covers everything under it: a rule for `bank.com` goes for `www.bank.com` and `login.bank.com` too, unless one of those has a rule of its own. "Read and act" and "Always allow" only cover the site itself. Use `*.site.com` to allow everything under it.

Without that, an agent can open any site you are logged in to and have not blocked. A web page that manages to trick the agent could make it do that as well. Block the sites that must stay out of reach, such as your bank, or turn it on.

Buying, booking, sending, publishing, uploading and deleting are asked about separately, whatever the site's permission. A yes counts for one press or one upload. It is dropped if the button, the total or the text changes before you answer. If you do not answer in 50 seconds, nothing happens and the agent is told to come back. Only you can turn this off, in the panel.

Apart from uploads, this goes by the words on buttons and in dialogs, in English and, for the most common ones, ten other languages. It sometimes asks about a button that only opens a form, and it can miss a purchase behind a button called "Next" or one that is only a picture. Treat it as a safety net, not a guarantee.

Things to know:

- On a blank page, which belongs to no site, code and passwords are refused.
- Permission follows the address in the tab. An approved page may embed frames from other sites, and the agent can see and use those too.
- `script` is powerful. Code running in a page can send what it reads to other sites. Code that plainly presses buttons or submits forms is refused while you are asked about buying and sending, but code can be written to get around that.
- Any program running as you can connect as an agent and use your logged-in sites, with the same limits as an agent. Every call is in the log, and the panel shows who is connected.
- Chrome lets no extension use the Chrome Web Store, its developer dashboard included. Agents are told so, and to leave that part to you.
- Chrome shows a "started debugging this browser" bar while an agent is working. Pressing Cancel on it pauses that agent.

## Several browser profiles

Add the extension in each profile that agents may use. Profiles without it are never touched. Each one has its own logins, tabs, blocked sites and settings.

With one of them open, agents use that one. With several open, an agent has to pick, and is told to ask you if you have not said which. Give each profile a name in the panel, so you can say "use my Work profile". The agent then stays there. If you close that profile, the agent stops and says so instead of moving to another.

## How it works

```
agent ── stdio MCP ── mcp-server ── local socket ── native-host ── extension ── chrome.debugger ── tabs
```

Chrome starts `native-host`, not an agent, so agents can come and go without breaking the link for the others. It runs from a copy in `~/.openbrowsable`, so clearing the npx cache does not break it. If agents bring different versions, the newest one stays. The extension asks for no host permissions and injects no content scripts.

Screenshots and recordings that an agent saves never replace a file it did not make itself.

## Benchmark

Compared with the Claude in Chrome extension on 27 December 2026, on a public set of jobs and on our own. OpenBrowsable took about half the time on both. On the public jobs it was not clearly cheaper, and the difference in jobs done could be chance.

### Public jobs

[REAL](https://github.com/agi-inc/REAL) by AGI, Inc. is a set of jobs on copies of well-known sites, each with its own check for whether the job was done. We took the first three jobs of every site that was still up, chosen before anything was run.

| Average per job, 27 jobs | OpenBrowsable | Claude in Chrome | Difference | Could it be chance? |
|---|---|---|---|---|
| Jobs done | 19 of 27 | 16 of 27 | 3 more | yes, p = 0.37 |
| Time | 33.6 s | 69.3 s | 51% less | no, p < 0.001 |
| Tool calls | 12.1 | 16.8 | 28% less | no, p = 0.003 |
| Output tokens | 2,010 | 3,550 | 43% less | no, p < 0.001 |
| Input tokens | 237,900 | 311,100 | 24% less | yes, p = 0.10 |
| Cost at list price | $0.137 | $0.154 | 11% less | yes, p = 0.26 |

OpenBrowsable was faster in 26 of the 27 jobs. On the 15 jobs that both finished, it took 27.8 s against 49.1 s and cost slightly more, $0.123 against $0.116. Each job was run once per side, five at a time, with a limit of five minutes. Both sides were told that the sites are test copies and that they could order, book and send without asking.

What to know about the score:

- **Both sides failed the same seven jobs.** Three wanted an exact job title that the task does not spell out. One wanted the word "event" in a post, and both wrote "Networking Evening". One booking was right, but the site stored it a day early because the test ran in India. In the last two, the site did not show what the check expects.
- **OpenBrowsable alone failed `opendining-1`.** That site shows no restaurants in a narrow window, and its test window was narrower than the other side's. That is a fault in our setup, but it still counts as a failure here.
- **Claude in Chrome alone failed four.** It would not enter a made-up card number (`staynb-2`), left the last step of a form undone (`zilloft-3`), and had two answers marked down (`networkin-2`, `zilloft-1`).
- **A model grades the written answers.** Grading them all three more times changed two, both for Claude in Chrome, one in each direction. The totals stayed the same.
- **Six jobs were run again for Claude in Chrome**, later the same day, because our script could not read the site's record the first time. Without those six it was 16 against 13 of 21, and 33.7 s against 63.3 s.
- **Three flight jobs are left out.** Chrome showed a security warning for that site on one side. OpenBrowsable had failed all three. The shopping site was unavailable.

The numbers and answers are in [`bench/results-real-2026-12-27.json`](bench/results-real-2026-12-27.json). To run it yourself:

```bash
CHROME="/path/to/Google Chrome for Testing" node bench/real.mjs --out real.json
node bench/report.mjs real.json
```

### Our own jobs

Both finished every job. OpenBrowsable took about half the time and half the cost.

| Average per job | OpenBrowsable | Claude in Chrome | Difference |
|---|---|---|---|
| Jobs done | 30 of 30 | 30 of 30 | none |
| Time | 13.0 s | 28.0 s | 54% less |
| Tool calls | 5.7 | 9.2 | 37% less |
| Input tokens | 54,800 | 113,800 | 52% less |
| Output tokens | 650 | 1,260 | 48% less |
| Cost at list price | $0.038 | $0.072 | 47% less |

OpenBrowsable was lower on every measure in all ten jobs (p = 0.002 for each, paired permutation test over jobs).

| Job | OpenBrowsable | Claude in Chrome |
|---|---|---|
| Fill in a long form | 13.2 s | 22.6 s |
| Find a row in a long table | 11.9 s | 16.9 s |
| Search, fill a cart, check out | 19.9 s | 37.6 s |
| Read a chart drawn on a canvas | 8.7 s | 20.5 s |
| Book through an embedded widget | 11.8 s | 26.2 s |
| Find out why a button fails | 12.3 s | 34.5 s |
| Use menus made of plain divs | 15.0 s | 35.9 s |
| Get past a cookie banner | 11.3 s | 30.1 s |
| Delete with a confirm dialog | 10.9 s | 28.8 s |
| Drag a card on a board | 15.2 s | 27.3 s |

How it was run: each job three times per side, with Claude Sonnet 5.6 in Claude Code 2.1.358 and Chrome 159 on one Mac. Both sides worked at the same time, three jobs each. The test site's server recorded what happened and decided whether a job was done. For the three jobs that only ask a question (table, chart, failing button), the answer was checked. Six of the jobs were also run one at a time, and neither side's times changed much.

Keep in mind:

- OpenBrowsable was called OpenBrowser when these were run, so the recorded results use that name.
- We wrote both OpenBrowsable and the jobs.
- The jobs are short and run on a local test site.
- OpenBrowsable ran in a fresh Chrome profile with approvals turned off. The Claude extension ran in an everyday Chrome.
- Only one model was tried, here and on the public jobs.
- Both sets were run before OpenBrowsable asked about buying and sending. The scripts in `bench/` turn that off, since nobody is there to answer.
- Both sets were run before the border, chip and pointer were added. Moving the pointer adds up to 0.2 s to an action in the tab you are looking at, and nothing in a background tab, which is where agents open theirs.

The numbers are in [`bench/results-2026-12-27.json`](bench/results-2026-12-27.json). To run it yourself, with the Claude extension connected in your own Chrome (this uses your Claude account):

```bash
CHROME="/path/to/Google Chrome for Testing" node bench/run.mjs --reps 3 --lanes 3 --out results.json
node bench/report.mjs results.json
```

## Working on it

To run your own copy instead of the one from the store:

```bash
npm install
node host/cli.mjs install
```

Open `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and pick the `extension` folder. Have only one of the two copies turned on. In your agent, use `node` with the full path to `host/cli.mjs` and `mcp`. After a change in `host/`, start an agent again and reload the extension.

`npm run zip` makes the file to upload to the Chrome Web Store, and `npm run store:images` the pictures for its page. What to fill in there is in [`store/listing.md`](store/listing.md). The `key` in `extension/manifest.json` gives your copy the same id as the one in the store, which the helper and the links above depend on.

## Tests

```bash
npm test
npx @puppeteer/browsers install chrome@stable
CHROME="/path/to/Google Chrome for Testing" npm run test:e2e
CHROME="/path/to/Google Chrome for Testing" npm run test:site
```

The end-to-end tests start their own Chrome with a temporary profile and never touch yours. Add `-- --headed` to `test:e2e` to watch.

## Website

The website is in `site/`: plain HTML, CSS and JavaScript, with nothing to build. `npm run site` shows it at `http://localhost:4321`. Reload the page to see a change. `npm run site:publish` puts what is committed there online at https://openbrowsable.github.io, by pushing the folder to the repository `openbrowsable/openbrowsable.github.io`.

| File | What it holds |
|---|---|
| `index.html` | the words and the structure |
| `css/base.css` | colours, type, buttons and the top of the page |
| `css/scene.css` | the animated picture of agents and a Chrome window |
| `css/sections.css` | everything below it |
| `css/responsive.css` | changes for smaller windows and reduced motion |
| `js/scene.js` | plays the picture: each agent's story is a list of steps |
| `privacy.html`, `css/privacy.css` | the privacy policy |
| `js/page.js` | sharing a tab, the question window, setup steps and copy buttons |
| `logo.svg`, `logo-small.svg` | the logo, and a version with bigger eyes for small icons |

`test:site` opens it at eight window sizes and uses its buttons.

## Status

First published on 27 December 2026, by one person, so expect rough edges.

- **Tested by programs**: agents use a real Chrome through the extension (`npm run test:e2e`). 0.1.2 passed on macOS, Windows and Ubuntu.
- **Used by hand** on macOS with Claude Code, Antigravity and opencode, and on Windows 11 with Claude Code. Not yet on Linux.
- **What it does on your computer**, what it cannot protect you from, and where in the code to check: [SECURITY.md](SECURITY.md).
- **What changed** in each version: [CHANGELOG.md](CHANGELOG.md). `@latest` takes new versions by itself. To decide yourself, name one: `npx openbrowsable@0.1.5 mcp`.

Apache-2.0. Includes [gifenc](https://github.com/mattdesl/gifenc) (MIT).
