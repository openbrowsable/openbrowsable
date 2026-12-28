# Security

What OpenBrowsable does on your computer, and where to check it. It is about 3,500 lines of plain JavaScript that nobody has to build first: what you read here is what runs.

## Report a problem

Please do not open a public issue. Use [Report a vulnerability](https://github.com/openbrowsable/openbrowsable/security/advisories/new), which only the maintainer can read.

## What it connects to

Nothing on the internet. Agent, helper and extension talk through a local socket and Chrome's native messaging. There is no server of ours, no account, no statistics and no open network port. A test looks through the code for anything else, on every change: [`test/unit.test.mjs`](test/unit.test.mjs), "nothing in the helper or the extension goes to the network by itself".

Two things around it do use the network: `npx` asks npm for the package, and Chrome loads the pages your agents open. What an agent reads from a page usually goes to the company behind its AI model.

## What it writes

| Where | What | Code |
|---|---|---|
| `~/.openbrowsable/host`, `native-host` | the helper that Chrome starts | [`host/register.mjs`](host/register.mjs) |
| `NativeMessagingHosts` in the settings folder of each Chromium browser, on Windows four entries in your part of the registry | a note that says where the helper is, and that only this extension may start it | [`host/register.mjs`](host/register.mjs) |
| `~/.openbrowsable/run` | which browsers are connected right now | [`host/native-host.mjs`](host/native-host.mjs) |
| `~/.openbrowsable/audit` | what agents did, without the text they typed or the code they ran | [`host/native-host.mjs`](host/native-host.mjs) |
| `~/.openbrowsable/recordings`, or where the agent was told to | screenshots and recordings an agent was asked to save. They never replace a file that was there | [`host/mcp-server.mjs`](host/mcp-server.mjs) |

Installing the npm package runs nothing. The first start of `openbrowsable mcp` writes the first two, and does not ask before it does. `npx openbrowsable uninstall` removes them. Take OpenBrowsable out of your agents as well, or the next start puts them back.

## What agents can do

- Nothing, until you press "Turn it on" in that browser profile.
- They see only the tabs in their own tab group.
- By default they can open and use any site you are logged in to, without a question for each site. You can block sites, make them read only, or be asked about every new site.
- You are asked before an agent runs code in a page, types into a password field or uploads a file, and before it presses something that buys, books, sends, publishes or deletes.

## What it does not protect you from

- Purchases and messages are recognised by the words on buttons. One can be missed. It is a safety net, not a guarantee.
- A web page can try to talk an agent into something. Block the sites that must stay out of reach, such as your bank, or give agents a browser profile of their own.
- Any program that runs as you can connect in the way an agent does, with the same limits.

[Permissions](README.md#permissions) in the README has the details.

## Is the package on npm this code?

- Versions after 0.1.1 are published by GitHub, not from somebody's computer: [`release.yml`](.github/workflows/release.yml). npm shows the commit and the run they came from, and `npm audit signatures` checks it.
- 0.1.0 and 0.1.1 were published by hand. Their files are the ones under the tags [`v0.1.0`](https://github.com/openbrowsable/openbrowsable/tree/v0.1.0) and [`v0.1.1`](https://github.com/openbrowsable/openbrowsable/tree/v0.1.1).
- To decide about each new version yourself, name one instead of `@latest`: `npx openbrowsable@0.1.2 mcp`. [CHANGELOG.md](CHANGELOG.md) says what is new.
