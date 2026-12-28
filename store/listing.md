# Chrome Web Store listing

Everything to fill in on the developer dashboard, in its order. Pictures are in `store/images`, made by `npm run store:images`.

## Order of work

1. Run `npm run zip` and upload `dist/openbrowsable-<version>.zip` as a draft.
2. Package tab, "View public key". Put that key in `extension/manifest.json` as `key`, on one line. The id changes with it.
3. Put the new id into the store links in `README.md` and `site/index.html`. `node host/cli.mjs id` prints it, and `npm test` fails until both match.
4. Commit, and run `npm run site:publish`, so the website has the new links.
5. Publish the npm package. A reviewer needs it to try the extension, and its helper only lets in the id from step 2.
6. Run `npm run zip` again, upload it, fill in the rest below, and send it for review.

For a new version: raise it in `package.json`, `package-lock.json` and `extension/manifest.json`, write what is new into `CHANGELOG.md`, run `npm test`, `npm run test:e2e` and `npm run test:site`, commit and push. Then `git tag v<version>` and `git push origin v<version>`: GitHub publishes it to npm after a yes from the maintainer. Then `npm run zip`, and upload the zip on the Package tab. Then paste what changed here since the last version, and send it for review.

Google says a review takes a few days for most extensions, and up to a few weeks. New developers and powerful permissions take longer, and this has both.

## Store listing tab

**Name** (comes from the manifest): OpenBrowsable

**Summary** (comes from the manifest, 132 characters at most)

> Let any MCP agent use this browser, in tabs of their own. You are asked before they buy, send, upload or delete.

**Description**

```
Let the coding agents on your computer use the Chrome you already have open, so they can check their own work while you watch.

An agent can write a change without ever seeing whether it works. With OpenBrowsable it can open the page, click through it, read what happened, and fix what is wrong.

WHAT YOU GET
- Each agent works in tabs of its own, in a coloured tab group. It sees none of your other tabs. Drag a tab into its group to share it, and drag it out to take it back.
- You see it work: a glowing border, a label that says which agent it is, and a pointer that shows where it clicks.
- You are asked before an agent runs code, types a password, or presses something that buys, sends, uploads or deletes.
- You can block sites, make them read only, or be asked about every new site.
- Logins and captchas stay yours. The agent hands you the tab and waits until you are done.
- A log on your computer shows what every agent did.

WHAT YOU NEED
This extension does nothing by itself. You need an agent that can start a local MCP server, and Node 20 or newer. After installing, press "Turn it on" on the page that opens. The next page has a prompt to copy into your agent, which then sets itself up. That also puts a small helper program on your computer, through which agents reach this extension.
Used with Claude Code, Antigravity and opencode on macOS, and with Claude Code on Windows 11. Version 0.1.2 was tested on macOS, Windows and Ubuntu.

YOUR DATA
Agents can read the pages in their own tabs, including sites you are logged in to: text, pictures, addresses, console messages and network requests. This goes to the agent on your computer that asked, and most agents pass it on to the company behind their AI model. OpenBrowsable has no server, and its makers receive nothing. Nothing is read until you press "Turn it on".

GOOD TO KNOW
- Chrome shows a "started debugging this browser" bar while an agent works. Pressing Cancel there pauses the agent.
- Purchases and messages are recognised by the words on buttons, so one can be missed. Block the sites that must stay out of reach, such as your bank.

Free and open source, under the Apache 2.0 licence. An independent project, not made or endorsed by the makers of Chrome or of any agent named here.
```

**Category:** Developer Tools

**Language:** English

**Store icon:** `extension/icons/128.png`

**Screenshots** (1280 x 800): `1-check.png`, `2-ask.png`, `3-tabs.png`, `4-login.png`, `5-rules.png`

**Small promo tile** (440 x 280): `tile.png`

**Marquee promo tile** (1400 x 560): `marquee.png`

**Homepage URL:** https://openbrowsable.github.io

**Support URL:** https://github.com/openbrowsable/openbrowsable/issues

**Mature content:** no

## Privacy practices tab

**Single purpose**

```
Lets AI agents that run on the user's own computer open and use web pages in this browser, in tabs that the user can see and take back.
```

**Why each permission is needed**

`debugger`

```
This is how an agent sees and uses a page: reading its outline, taking a screenshot, clicking and typing. It is only attached to tabs in an agent's own tab group, after the user has turned the extension on, and let go when the agent leaves or the user takes the tab back. It replaces content scripts and access to all sites, neither of which the extension asks for. It is also how a developer's agent runs JavaScript in a page it is testing, for example to read a value (Runtime.evaluate). That code comes from the user's agent, runs in the web page and never in the extension, and the user is asked first, for each site. All of the extension's own code is in the package.
```

`nativeMessaging`

```
The agents are programs on the user's computer, such as Claude Code. They reach the extension through a local helper program, com.openbrowsable.host. This avoids opening a network port that other programs or websites could reach.
```

`tabs`

```
To check the address of a tab against the user's site rules before an agent reads it or acts in it, and to show the titles of open tabs to the user when they choose one to share.
```

`tabGroups`

```
Each agent's tabs are kept in a named, coloured tab group. The group decides which tabs an agent can use: the user shares a tab by dragging it in, and takes it back by dragging it out.
```

`webNavigation`

```
To notice when a page an agent is using opens another tab, so that this tab goes into the same agent's group. Only the event onCreatedNavigationTarget is used.
```

`storage`

```
To keep the user's settings, their rules for sites, and the name they gave this browser profile.
```

`alarms`

```
To look for the local helper program every 30 seconds while it is not connected.
```

**Are you using remote code?** Yes. The dashboard does not always show this question. The text for `debugger` above says the same, so nothing is missing without it.

```
All of the extension's own code is in the package. One feature for developers runs JavaScript that the user's agent supplies, for example to read a value while testing a page. It runs in the web page, never in the extension, through chrome.debugger (Runtime.evaluate), the API that the Manifest V3 policy names for this. The user is asked first, for each site.
```

**What user data do you plan to collect?** Tick these. None of it reaches us, but the store's rules count passing data to a program on the same computer as handling it.

| Tick | Because |
|---|---|
| Website content | agents read the pages in their tabs |
| Web history | agents see the addresses and titles of those pages |
| User activity | agents can list the network requests those pages make |
| Authentication information | an agent can type a password after the user agrees |
| Personal communications | a page an agent reads can be a mailbox or a chat |
| Personally identifiable information | the same goes for names and addresses |

**Certifications:** all three are true. Data is not sold or passed on outside the approved uses, not used for anything but the single purpose, and not used to judge creditworthiness.

**Privacy policy URL:** https://openbrowsable.github.io/privacy.html

## Test instructions tab

```
Needs a Mac with Node 20 or newer. No account or AI agent is needed.
1. Install the extension. On the page that opens, press "Turn it on".
2. In a terminal, run: npx -y openbrowsable@latest try
It sets up the local helper, opens example.com in a tab group of its own with a glowing border, and prints what an agent would get.
3. The toolbar icon opens the panel, with rules for sites.
To remove the helper: npx openbrowsable uninstall
```
